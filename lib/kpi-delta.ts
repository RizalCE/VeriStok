/**
 * Label perbandingan KPI dashboard dengan kemarin (desain 02 Dashboard).
 * Nilai positif berarti jumlahnya bertambah dibanding kemarin.
 */
export function labelDelta(delta: number): string {
  if (delta > 0) return `+${delta} from yesterday`;
  if (delta < 0) return `−${Math.abs(delta)} from yesterday`;
  return "Same as yesterday";
}
