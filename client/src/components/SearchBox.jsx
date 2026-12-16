import { useState, useEffect } from 'react';
import { Icon } from './Icon.jsx';

export default function SearchBox({ initial = '', onSubmit, placeholder = 'Search products, e.g. lapte, oua, cafea…', autoFocus, onChange }) {
  const [v, setV] = useState(initial);
  useEffect(() => setV(initial), [initial]);
  return (
    <form
      className="searchbox"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(v.trim());
      }}
    >
      <Icon name="search" size={20} />
      <input
        type="search"
        value={v}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label="Search products"
        onChange={(e) => {
          setV(e.target.value);
          onChange?.(e.target.value);
        }}
      />
      {onSubmit && <button type="submit">Search</button>}
    </form>
  );
}
