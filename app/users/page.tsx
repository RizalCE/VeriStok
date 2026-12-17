"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiFetch } from "@/lib/api-client";

type Role = "OWNER" | "ADMIN" | "STAFF";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
};

const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  STAFF: "Staff",
};

export default function UsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("STAFF");
  const [saving, setSaving] = useState(false);

  const [temporaryPassword, setTemporaryPassword] = useState<{ email: string; password: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<{ data: UserRow[] }>("/api/v1/users");
      setUsers(result.data);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat daftar user.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    apiFetch<{ data: UserRow[] }>("/api/v1/users")
      .then((result) => {
        if (ignore) return;
        setUsers(result.data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat daftar user.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const result = await apiFetch<{ user: UserRow; temporaryPassword: string }>("/api/v1/users", {
        method: "POST",
        body: JSON.stringify({ name, email, role }),
      });
      setCreateOpen(false);
      setName("");
      setEmail("");
      setRole("STAFF");
      setTemporaryPassword({ email: result.user.email, password: result.temporaryPassword });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal membuat user.");
    } finally {
      setSaving(false);
    }
  }

  async function patchUser(id: string, patch: { role?: Role; isActive?: boolean }) {
    setError(null);
    try {
      await apiFetch(`/api/v1/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengubah user.");
      await load();
    }
  }

  async function resetPassword(user: UserRow) {
    setError(null);
    try {
      const result = await apiFetch<{ temporaryPassword: string }>(`/api/v1/users/${user.id}/reset-password`, {
        method: "POST",
      });
      setTemporaryPassword({ email: user.email, password: result.temporaryPassword });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal me-reset password.");
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-teal-dark">Kelola user</h1>
          <p className="text-muted-foreground">Buat akun, ubah role, nonaktifkan, dan reset password.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>Buat user</Button>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Memuat...
                </TableCell>
              </TableRow>
            ) : users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Belum ada user.
                </TableCell>
              </TableRow>
            ) : (
              users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.name}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    <Select
                      value={user.role}
                      onValueChange={(value) => void patchUser(user.id, { role: value as Role })}
                    >
                      <SelectTrigger className="w-32" size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="OWNER">{ROLE_LABEL.OWNER}</SelectItem>
                        <SelectItem value="ADMIN">{ROLE_LABEL.ADMIN}</SelectItem>
                        <SelectItem value="STAFF">{ROLE_LABEL.STAFF}</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {user.isActive ? (
                      <Badge>Aktif</Badge>
                    ) : (
                      <Badge variant="secondary">Nonaktif</Badge>
                    )}
                    {user.mustChangePassword ? (
                      <span className="ml-2 text-xs text-muted-foreground">password sementara</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="space-x-2 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void patchUser(user.id, { isActive: !user.isActive })}
                    >
                      {user.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void resetPassword(user)}>
                      Reset password
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Buat user baru</DialogTitle>
              <DialogDescription>
                User mendapat password sementara dan harus menggantinya saat login pertama.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-1">
              <Label htmlFor="name">Nama</Label>
              <Input id="name" required value={name} onChange={(event) => setName(event.target.value)} />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="role">Role</Label>
              <Select value={role} onValueChange={(value) => setRole(value as Role)}>
                <SelectTrigger id="role" size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="OWNER">Owner</SelectItem>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="STAFF">Staff</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Buat user"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={temporaryPassword !== null} onOpenChange={(open) => !open && setTemporaryPassword(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Password sementara</DialogTitle>
            <DialogDescription>
              Password ini hanya ditampilkan sekali. Salin dan serahkan ke user
              {temporaryPassword ? ` (${temporaryPassword.email})` : ""}.
            </DialogDescription>
          </DialogHeader>
          <code className="rounded-md border border-border bg-cream px-3 py-2 text-sm">
            {temporaryPassword?.password}
          </code>
          <DialogFooter>
            <Button onClick={() => setTemporaryPassword(null)}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
