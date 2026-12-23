"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { one } from "@/lib/db";
import { SESSION_COOKIE, signSession } from "@/lib/session";

type State = { error?: string };

export async function login(_: State, fd: FormData): Promise<State> {
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "/");

  const u = await one<{ id: number; username: string; name: string; role: string; pass_hash: string; location_code: string | null }>(
    "select id, username, name, role, pass_hash, location_code from app_user where username = $1",
    [username],
  );
  if (!u) return { error: "Username atau password salah." };
  const [salt, hash] = u.pass_hash.split(":");
  if (!timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32))) {
    return { error: "Username atau password salah." };
  }

  const token = await signSession({ uid: u.id, username: u.username, name: u.name, role: u.role, loc: u.location_code });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 12 * 3600,
  });
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
