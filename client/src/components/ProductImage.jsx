import { useState } from 'react';
import { thumb } from '../api.js';

// falls back to a placeholder when there's no image or it fails to load
export default function ProductImage({ src, size = 300, alt = '', className = '', lazy = true }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`img-ph ${className}`} role="img" aria-label={alt || 'No photo'}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h2l2.2 10.2a1 1 0 0 0 1 .8h9.4a1 1 0 0 0 1-.8L20.5 9H6.2" />
          <circle cx="9.5" cy="20" r="1.2" />
          <circle cx="17" cy="20" r="1.2" />
        </svg>
        <span>No photo</span>
      </div>
    );
  }
  return (
    <img src={thumb(src, size)} alt={alt} className={className} loading={lazy ? 'lazy' : undefined}
      onError={() => setFailed(true)} />
  );
}
