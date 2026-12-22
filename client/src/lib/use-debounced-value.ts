import { useEffect, useState } from "react";

/** Follows `value` after it has stayed the same for `delayMilliseconds`. */
export function useDebouncedValue<Value>(value: Value, delayMilliseconds: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMilliseconds);
    return () => clearTimeout(timer);
  }, [value, delayMilliseconds]);
  return debounced;
}
