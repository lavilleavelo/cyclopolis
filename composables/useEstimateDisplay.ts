export function useEstimateDisplay() {
  return useState<boolean>('show-estimated-counts', () => true);
}
