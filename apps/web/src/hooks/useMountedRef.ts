import { useEffect, useRef } from 'react';

/** `current` is false once the component has unmounted. For async handlers that outlive it. */
export function useMountedRef() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
