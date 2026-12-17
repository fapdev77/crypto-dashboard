export function formatCoinAmount(val: number, decimals = 8, showPlus = false): string {
  const eps = Math.pow(10, -decimals) / 2;
  const safe = !Number.isFinite(val) || Math.abs(val) < eps ? 0 : val;
  const sign = safe > 0 && showPlus ? '+' : safe < 0 ? '-' : '';
  return `${sign}${Math.abs(safe).toFixed(decimals)}`;
}

export function formatUsdAmount(val: number | null, showPlus = false): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const safe = Math.abs(val) < 0.005 ? 0 : val;
  const sign = safe > 0 && showPlus ? '+' : safe < 0 ? '-' : '';
  return `${sign}$${Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
