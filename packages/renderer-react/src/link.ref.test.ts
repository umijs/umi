/** @jest-environment jsdom */

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { LinkWithPrefetch } from './link';
import { useIntersectionObserver } from './useIntersectionObserver';

jest.mock('./useIntersectionObserver');
jest.mock('react-router-dom', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('react-router-dom'),
    Link: React.forwardRef<HTMLAnchorElement>((_, ref) => {
      const anchor = React.useRef<HTMLAnchorElement>(null);
      // Simulate React 19 calling the returned cleanup instead of ref(null).
      React.useLayoutEffect(() => {
        if (typeof ref === 'function') return ref(anchor.current);
      }, [ref]);
      return React.createElement('a', { ref: anchor });
    }),
  };
});

test('clears the viewport ref when a callback ref returns a cleanup', () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const cleanup = jest.fn();
  const ref = jest.fn(() => cleanup);
  function render(to: string) {
    flushSync(() => {
      root.render(
        React.createElement(LinkWithPrefetch, {
          to,
          ref,
          prefetch: 'viewport',
        }),
      );
    });
  }

  try {
    render('/orders');
    const anchor = container.querySelector('a');
    const [viewportRef] = jest.mocked(useIntersectionObserver).mock.calls[0];
    expect(anchor).not.toBeNull();
    expect(viewportRef.current).toBe(anchor);
    expect(cleanup).not.toHaveBeenCalled();

    render('');
    expect(viewportRef.current).toBeNull();
    expect(ref.mock.calls).toEqual([[anchor]]);
    expect(cleanup).toHaveBeenCalledTimes(1);
  } finally {
    root.unmount();
  }
});
