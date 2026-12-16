import { NavLink, Route, Routes, Link } from 'react-router-dom';
import Home from './pages/Home.jsx';
import Search from './pages/Search.jsx';
import Product from './pages/Product.jsx';
import Compare from './pages/Compare.jsx';
import Check from './pages/Check.jsx';
import Deals from './pages/Deals.jsx';
import Basket from './pages/Basket.jsx';
import { Icon } from './components/Icon.jsx';

const NAV = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/compare', label: 'Compare', icon: 'scale' },
  { to: '/basket', label: 'Basket', icon: 'basket' },
  { to: '/check', label: 'In store', icon: 'tag' },
  { to: '/deals', label: 'Deals', icon: 'flame' },
];

export default function App() {
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="logo" aria-label="Kprice home">
            <span className="logo-mark">K</span>
            <span className="logo-text">price</span>
          </Link>
          <nav className="topnav" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<Search />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/check" element={<Check />} />
          <Route path="/deals" element={<Deals />} />
          <Route path="/basket" element={<Basket />} />
          <Route path="*" element={<p className="empty">Page not found. <Link to="/">Go home</Link></p>} />
        </Routes>
      </main>

      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
