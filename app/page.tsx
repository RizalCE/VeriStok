export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">VeriStok</h1>
      <p className="text-muted-foreground">
        Sistem manajemen inventaris gudang toko kebutuhan pokok. Tahap 1 selesai: schema database,
        migrasi, dan CI.
      </p>
      <a
        href="/api/v1/health"
        className="rounded-md bg-primary px-4 py-2 text-white hover:bg-teal-dark"
      >
        Cek koneksi database
      </a>
    </main>
  );
}
