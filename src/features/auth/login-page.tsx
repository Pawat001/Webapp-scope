import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/app/queries";

export function LoginPage() {
  const { user, signIn } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [username, password]);

  if (user) return <Navigate to="/" />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn({ username: username.trim(), password });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-10">
      <section className="surface w-full max-w-md p-6 sm:p-8" aria-labelledby="login-title">
        <div className="mb-7 flex items-center gap-3">
          <img src="/Rmutp.png" alt="" className="size-12" />
          <div>
            <p className="text-sm font-medium text-muted-foreground">ระบบประเมินบุคลากรสายวิชาการ</p>
            <h1 id="login-title" className="text-xl font-semibold">
              เข้าสู่ระบบ
            </h1>
          </div>
        </div>
        <form className="space-y-5" onSubmit={(event) => void submit(event)}>
          <div className="space-y-2">
            <Label htmlFor="username">ชื่อผู้ใช้หรือบัญชีมหาวิทยาลัย</Label>
            <Input
              id="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              placeholder="เช่น admin หรือ personnel1"
              disabled={busy}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">รหัสผ่าน</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                disabled={busy}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <LogIn />}
            {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
          </Button>
        </form>
        <details className="mt-5 rounded-md border px-3 py-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">บัญชีทดสอบสำหรับนักพัฒนา</summary>
          <div className="mt-2 space-y-1">
            <p>Admin: admin / admin123</p>
            <p>Personnel 1: personnel1 / personnel123</p>
            <p>Personnel 2: personnel2 / personnel123</p>
            <p>Personnel + HR: hr1 / hr123</p>
            <p>การเข้าสู่ระบบนี้เป็น mock เฉพาะสภาพแวดล้อมพัฒนา ไม่ใช่ระบบยืนยันตัวตนจริง</p>
          </div>
        </details>
      </section>
    </main>
  );
}
