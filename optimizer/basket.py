"""Basket optimizer (MILP). Reads the problem as JSON on stdin and prints the result as JSON.

Items i on the list, candidate products j in C(i), preferred-brand products P(i).
c_j price per pack, s_j pack size, m_i minimum, w_i wanted amount, p_i priority, B budget.

n_j  packs of j (integer; kg for products sold by weight)
y_i  useful amount of i,               0 <= y_i <= w_i
z_i  part of y_i in the preferred brand, 0 <= z_i <= y_i

max  100 * sum p_i y_i / w_i / sum p_i  +  BETA * sum z_i / w_i  -  EPS * sum c_j n_j
s.t. y_i <= sum_{C(i)} s_j n_j
     z_i <= sum_{P(i)} s_j n_j
     sum_{C(i)} s_j n_j >= m_i
     sum c_j n_j <= B

BETA and EPS are small enough that coverage always comes first, then the preferred brand,
then the lower price. "Only this brand" is handled by the server (other products are left out).

Extra solves for the report: min cost of the minimums and of the full list, the LP relaxation
(integrality gap, shadow price of the budget) and the same model with budget + 10.
"""
import json
import math
import sys

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, linprog, milp

BETA = 0.05
EPS = 1e-5
TIME_LIMIT = 10


class Problem:
    def __init__(self, data):
        self.items = data["items"]
        self.budget = data.get("budget")
        self.step = data.get("whatIfStep") or 10
        self.cands = []  # (item index, candidate)
        for i, it in enumerate(self.items):
            for c in it["candidates"]:
                self.cands.append((i, c))
        self.J = len(self.cands)
        self.I = len(self.items)
        self.price = np.array([c["price"] for _, c in self.cands], dtype=float)
        self.size = np.array([c["size"] for _, c in self.cands], dtype=float)
        self.weighted = np.array([bool(c.get("weighted")) for _, c in self.cands])
        self.pref = np.array([bool(c.get("preferred")) and it_has_pref(self.items[i]) for i, c in self.cands])
        self.has_pref = np.array([it_has_pref(it) for it in self.items])
        self.item_of = np.array([i for i, _ in self.cands])
        self.want = np.array([float(it["want"]) for it in self.items])
        self.min = np.array([float(it.get("min") or 0) for it in self.items])
        self.prio = np.array([float(it.get("priority") or 1) for it in self.items])
        # never more packs than needed to reach the wanted amount
        self.n_ub = np.array([
            self.want[i] if self.weighted[j] else math.ceil(self.want[i] / self.size[j] - 1e-9)
            for j, (i, _) in enumerate(self.cands)
        ], dtype=float)

    def S(self):
        """I x J matrix: row i holds pack sizes of item i's candidates."""
        m = np.zeros((self.I, self.J))
        m[self.item_of, np.arange(self.J)] = self.size
        return m

    # variables: x = [n (J), y (I), z (I)]
    def score_model(self, budget, pure=False):
        J, I = self.J, self.I
        S = self.S()
        SP = S * self.pref
        weight = 100 * self.prio / self.want / self.prio.sum()
        beta, eps = (0.0, 0.0) if pure else (BETA, EPS)
        c = np.concatenate([eps * self.price, -weight, -beta / self.want])  # milp minimizes
        Z, E = np.zeros((I, I)), np.eye(I)
        rows, rhs, names = [], [], []
        # y_i - S_i n <= 0
        rows.append(np.hstack([-S, E, Z])); rhs.append(np.zeros(I)); names += [("cover", i) for i in range(I)]
        # z_i - SP_i n <= 0   and   z_i - y_i <= 0
        rows.append(np.hstack([-SP, Z, E])); rhs.append(np.zeros(I)); names += [("pref", i) for i in range(I)]
        rows.append(np.hstack([np.zeros((I, J)), -E, E])); rhs.append(np.zeros(I)); names += [("prefcap", i) for i in range(I)]
        # -S_i n <= -m_i
        rows.append(np.hstack([-S, Z, Z])); rhs.append(-self.min); names += [("min", i) for i in range(I)]
        if budget is not None:
            rows.append(np.concatenate([self.price, np.zeros(2 * I)])[None, :]); rhs.append(np.array([budget]))
            names.append(("budget", None))
        A = np.vstack(rows)
        b = np.concatenate(rhs)
        lb = np.zeros(J + 2 * I)
        ub = np.concatenate([self.n_ub, self.want, np.where(self.has_pref, self.want, 0)])
        integ = np.concatenate([(~self.weighted).astype(int), np.zeros(2 * I, dtype=int)])
        return c, A, b, lb, ub, integ, names

    def solve_score(self, budget, integer=True):
        c, A, b, lb, ub, integ, names = self.score_model(budget, pure=not integer)
        if integer:
            res = milp(c, constraints=LinearConstraint(A, -np.inf, b), integrality=integ,
                       bounds=Bounds(lb, ub), options={"time_limit": TIME_LIMIT})
            if res.x is None:
                return None
            n = self.clean(res.x[: self.J])
            return self.describe(n)
        res = linprog(c, A_ub=A, b_ub=b, bounds=list(zip(lb, ub)), method="highs")
        if res.status != 0:
            return None
        n = res.x[: self.J]
        out = self.describe(n, rounded=False)
        if budget is not None:
            k = names.index(("budget", None))
            # dual of the budget row; the relaxation uses only the coverage objective,
            # so this is the % of the list one more RON buys (0 if the budget isn't binding)
            out["budgetShadow"] = round(max(0.0, -float(res.ineqlin.marginals[k])), 4)
        return out

    def solve_cost(self, target):
        """Cheapest basket that reaches `target` of every item, any brand."""
        S = self.S()
        res = milp(self.price, constraints=LinearConstraint(S, target, np.inf),
                   integrality=(~self.weighted).astype(int), bounds=Bounds(np.zeros(self.J), self.n_ub),
                   options={"time_limit": TIME_LIMIT})
        if res.x is None:
            return None
        return self.describe(self.clean(res.x))

    def naive(self):
        """Baseline for comparison: each wanted amount at the median price per unit of its candidates."""
        cost = 0.0
        items = []
        for i, it in enumerate(self.items):
            units = sorted(self.price[j] / self.size[j] for j in range(self.J) if self.item_of[j] == i)
            median = units[len(units) // 2] if len(units) % 2 else (units[len(units) // 2 - 1] + units[len(units) // 2]) / 2
            cost += median * self.want[i]
            items.append({"key": it["key"], "unitPrice": round(median, 2)})
        return {"cost": round(cost, 2), "items": items}

    def clean(self, n):
        # kg are rounded down to 10 g so rounding never pushes the basket over budget
        n = np.where(self.weighted, np.floor(n * 100 + 1e-6) / 100, np.round(n))
        return np.maximum(n, 0)

    def describe(self, n, rounded=True):
        bought = self.S() @ n
        got = np.minimum(bought, self.want)
        score = float(100 * (self.prio * got / self.want).sum() / self.prio.sum())
        cost = float(self.price @ n)
        items = []
        for i, it in enumerate(self.items):
            picks = []
            for j in range(self.J):
                if self.item_of[j] == i and n[j] > 1e-6:
                    cand = self.cands[j][1]
                    picks.append({"id": cand["id"], "qty": round(float(n[j]), 3),
                                  "amount": round(float(n[j] * self.size[j]), 3),
                                  "cost": round(float(n[j] * self.price[j]), 2)})
            picks.sort(key=lambda p: -p["cost"])
            pref_amount = float(sum(n[j] * self.size[j] for j in range(self.J) if self.item_of[j] == i and self.pref[j]))
            items.append({"key": it["key"], "bought": round(float(bought[i]), 3), "got": round(float(got[i]), 3),
                          "preferred": round(min(pref_amount, float(got[i])), 3), "picks": picks})
        return {"score": round(score, 2), "cost": round(cost, 2), "items": items}


def it_has_pref(item):
    return bool(item.get("preferBrand"))


def main():
    data = json.load(sys.stdin)
    p = Problem(data)
    if p.J == 0:
        return {"status": "error", "message": "No products to choose from."}
    for i, it in enumerate(p.items):
        if not it["candidates"]:
            return {"status": "error", "message": f"No products found for “{it['name']}”."}

    must = p.solve_cost(p.min) if p.min.sum() > 0 else {"cost": 0.0, "items": []}
    full = p.solve_cost(p.want)
    naive = p.naive()
    out = {
        "status": "optimal",
        "budget": p.budget,
        "mustHaveCost": must["cost"] if must else None,
        "fullList": full,
        "naive": {"cost": naive["cost"], "items": naive["items"]},
    }
    if p.budget is not None and must and must["cost"] > p.budget + 1e-9:
        out.update(status="infeasible",
                   message=f"The must-have quantities cost at least {must['cost']:.2f} RON, more than the budget.")
        return out

    best = p.solve_score(p.budget)
    if best is None:
        return {**out, "status": "error", "message": "The solver did not find a solution."}
    out["best"] = best
    out["lp"] = p.solve_score(p.budget, integer=False)
    if p.budget is not None and best["score"] < 99.99:
        more = p.solve_score(p.budget + p.step)
        if more:
            out["whatIf"] = {"step": p.step, **more}
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        result = main()
    except Exception as e:
        result = {"status": "error", "message": f"Optimizer error: {e}"}
    json.dump(result, sys.stdout, ensure_ascii=False)
