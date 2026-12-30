import React from 'react';

export function useIntersectionObserver<T extends Element>(
  ref: React.RefObject<T>,
  callback: (entry: IntersectionObserverEntry | undefined) => void,
  intersectionObserverOptions: IntersectionObserverInit = {},
  options: { disabled?: boolean } = {},
): IntersectionObserver | null {
  // A polyfill may load after the component mounts. Keep the hook order stable.
  const Observer =
    typeof IntersectionObserver === 'function' ? IntersectionObserver : null;
  const observerRef = React.useRef<IntersectionObserver | null>(null);
  React.useEffect(() => {
    if (!ref.current || !Observer || options.disabled) return;

    const observer = new Observer(([entry]) => {
      callback(entry);
    }, intersectionObserverOptions);
    observerRef.current = observer;
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [Observer, callback, intersectionObserverOptions, options.disabled, ref]);
  return Observer ? observerRef.current : null;
}
