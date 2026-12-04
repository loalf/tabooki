/** US dollars as the back office shows them: "1,86 $", small amounts with three decimals. */
export const usd = (value: number | null | undefined) =>
  value == null
    ? '—'
    : value > 0 && value < 0.005
      ? '< 0,01 $'
      : `${value.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: value < 0.1 && value > 0 ? 3 : 2 })} $`

/** Stored images, through the back office's own route (/api/media is the app's firewall). */
export const media = (url: string | null | undefined) => (url?.startsWith('/api/media/') ? url.replace('/api/media/', '/api/admin/media/') : (url ?? undefined))
