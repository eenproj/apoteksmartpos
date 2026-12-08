import React, {useEffect} from 'react';
import {createPortal} from 'react-dom';

const DYNAMIC_STYLE_ID = 'apotek-dynamic-page-style';

export const PrintPortal: React.FC<{
  pageCss: string;
  children: React.ReactNode;
}> = ({pageCss, children}) => {
  useEffect(() => {
    document.body.classList.add('has-print-portal');

    let styleEl = document.getElementById(DYNAMIC_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = DYNAMIC_STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { ${pageCss} }`;

    return () => {
      const remaining = document.querySelectorAll('.apotek-print-sheet');
      if (remaining.length === 0) {
        document.body.classList.remove('has-print-portal');
        document.getElementById(DYNAMIC_STYLE_ID)?.remove();
      }
    };
  }, [pageCss]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="apotek-print-sheet hidden print:block">{children}</div>,
    document.body,
  );
};
