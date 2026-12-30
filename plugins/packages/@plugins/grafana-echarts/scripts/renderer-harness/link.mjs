import { createElement, forwardRef } from 'react';

// Grafana UI sanitizes href and passes it as a string to Link. The sandbox has no client-side router.
export const Link = forwardRef(function Link({ to, ...props }, ref) {
  return createElement('a', { ...props, href: to, ref });
});
