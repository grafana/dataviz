export function renderColor(ms: number) {
  if (ms < 40) {
    return 'success';
  }
  if (ms < 100) {
    return 'warning';
  }
  return 'error';
}
