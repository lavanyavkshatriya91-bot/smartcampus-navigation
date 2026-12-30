import { useEffect, useRef, useState } from 'react';
import { Accessibility, Building2, Calendar, MapPin, Search, User, X } from 'lucide-react';
import type { SearchResultItem } from '@scn/shared-types';
import { searchCampus } from '../api';

interface SearchBoxProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  dotColor: string;
  accessibleOnly?: boolean;
  onSelect: (item: SearchResultItem) => void;
  onClear?: () => void;
}

function EntityIcon({ type }: { type: SearchResultItem['entityType'] }) {
  switch (type) {
    case 'building':
      return <Building2 size={15} />;
    case 'person':
      return <User size={15} />;
    case 'event':
      return <Calendar size={15} />;
    default:
      return <MapPin size={15} />;
  }
}

export function SearchBox({
  id,
  label,
  placeholder,
  value,
  dotColor,
  accessibleOnly = false,
  onSelect,
  onClear,
}: SearchBoxProps) {
  const [inputValue, setInputValue] = useState(value);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchCampus(inputValue, accessibleOnly);
        if (!cancelled) {
          setResults(items);
          setActiveIndex(items.length > 0 ? 0 : -1);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inputValue, open, accessibleOnly]);

  const handleSelect = (item: SearchResultItem) => {
    setInputValue(item.title);
    setOpen(false);
    onSelect(item);
  };

  return (
    <div className="search-box" ref={containerRef}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className={`search-input-wrap ${open ? 'focused' : ''}`}>
        <span className="search-dot" style={{ backgroundColor: dotColor }} aria-hidden="true" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          placeholder={placeholder}
          value={inputValue}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setInputValue(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              setOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) => Math.min(prev + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) => Math.max(prev - 1, 0));
            } else if (e.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
              e.preventDefault();
              handleSelect(results[activeIndex]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {inputValue ? (
          <button
            type="button"
            className="icon-clear-btn"
            aria-label={`Clear ${label}`}
            onClick={() => {
              setInputValue('');
              setOpen(true);
              onClear?.();
            }}
          >
            <X size={14} />
          </button>
        ) : (
          <Search size={14} className="search-trailing-icon" aria-hidden="true" />
        )}
      </div>

      {open && (
        <ul id={`${id}-listbox`} role="listbox" className="search-dropdown">
          {loading && <li className="search-status">Searching campus…</li>}
          {!loading && results.length === 0 && (
            <li className="search-status">No matching rooms, buildings, or people found.</li>
          )}
          {!loading &&
            results.map((item, idx) => (
              <li
                key={`${item.entityType}-${item.id}`}
                role="option"
                aria-selected={idx === activeIndex}
                className={`search-option ${idx === activeIndex ? 'active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(item);
                }}
              >
                <span className={`entity-icon entity-${item.entityType}`}>
                  <EntityIcon type={item.entityType} />
                </span>
                <div className="option-text">
                  <div className="option-title">
                    <span>{item.title}</span>
                    {item.badge && <span className="option-badge">{item.badge}</span>}
                  </div>
                  <div className="option-sub">
                    {item.subtitle}
                    {item.isAccessible && (
                      <span className="access-inline" title="Accessible">
                        <Accessibility size={11} />
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
