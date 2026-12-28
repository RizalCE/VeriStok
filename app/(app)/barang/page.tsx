import BarangClient from "./barang-client";

/**
 * Halaman barang menerima filter status dari tautan dashboard,
 * mis. /barang?status=KRITIS,MENIPIS.
 */
export default async function BarangPage({ searchParams }: PageProps<"/barang">) {
  const params = await searchParams;
  const status = Array.isArray(params.status) ? params.status[0] : params.status;

  return <BarangClient statusAwal={status} />;
}
