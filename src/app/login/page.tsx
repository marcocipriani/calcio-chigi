"use client"

import { useState, useEffect } from 'react'
import { supabaseBrowser as supabase } from '@/lib/supabaseBrowser'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardDescription } from "@/components/ui/card"
import { Loader2, Mail } from 'lucide-react'
import { toast } from "sonner"
import { Label } from "@/components/ui/label"
import { PageContainer } from "@/components/layout/PageContainer"
import { safeNext } from "@/lib/safe-next"
import { toastError } from "@/lib/errors"

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [next, setNext] = useState('/')
  const router = useRouter()

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const target = safeNext(params.get('next'))
    setNext(target)
    if (params.get('error')) {
      toast.error("Link scaduto o già usato", {
        description: "Richiedine uno nuovo oppure usa il codice dell’email.",
      })
    }

    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        router.replace(target)
      }
    }
    checkUser()
  }, [router])

  const callbackUrl = () => {
    const origin = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin
    return `${origin}/auth/callback?next=${encodeURIComponent(next)}`
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    setLoading(false)
    if (error) {
      toast.error("Codice non valido o scaduto")
      return
    }
    router.replace(next)
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    const redirectTo = callbackUrl()

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectTo,
        shouldCreateUser: true, 
      }
    })

    if (error) {
      toastError("Link di accesso non inviato", error)
      setLoading(false)
    } else {
      setSent(true)
      setLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    setGoogleLoading(true)

    // Niente prompt=consent: Google chiede il consenso solo al primo accesso.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callbackUrl() },
    })

    if (error) {
        toastError("Accesso con Google non riuscito", error)
        setGoogleLoading(false)
    }
  }

  return (
    <PageContainer
      className="min-h-[calc(100dvh-4rem)] bg-slate-100 dark:bg-slate-950"
      contentClassName="flex min-h-[calc(100dvh-6rem)] items-center justify-center"
    >
      <Card className="w-full max-w-sm shadow-xl border-t-4 border-t-primary animate-in fade-in zoom-in-95 duration-300">
        <CardHeader className="flex flex-col items-center gap-4 pb-2">
          {/* Il logo contiene già il nome del circolo: il titolo serve agli screen reader. */}
          <h1 className="sr-only">Accedi a Calcio Chigi</h1>

          <div className="relative h-36 w-30">
            <Image
              alt="Logo Circolo Chigi"
              className="object-contain dark:hidden"
              fill
              priority
              sizes="120px"
              src="/brand/logos/logo-circolo-chigi-light.webp?v=2"
            />
            <Image
              alt="Logo Circolo Chigi"
              className="hidden object-contain dark:block"
              fill
              priority
              sizes="120px"
              src="/brand/logos/logo-circolo-chigi.webp?v=2"
            />
          </div>

          <CardDescription className="text-center">
              Accedi per gestire presenze e voti
          </CardDescription>
        </CardHeader>

        <CardContent>
          {sent ? (
            <div className="text-center space-y-4 py-4 animate-in fade-in slide-in-from-bottom-2">
                <div className="mx-auto w-12 h-12 bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300 rounded-full flex items-center justify-center">
                    <Mail aria-hidden="true" className="h-6 w-6" />
                </div>
                <div role="status">
                    <h2 className="font-bold text-lg text-green-700 dark:text-green-300">Email inviata!</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                        Apri il link oppure inserisci qui il codice ricevuto (controlla anche lo spam).
                    </p>
                </div>
                <form onSubmit={handleVerify} className="space-y-3">
                    <Label className="sr-only" htmlFor="login-code">Codice</Label>
                    <Input
                        id="login-code"
                        name="code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        // La lunghezza dipende dalla config Auth di Supabase (6–8).
                        pattern="[0-9]{6,8}"
                        maxLength={8}
                        placeholder="123456"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                        required
                        className="h-11 text-center font-mono text-lg tracking-[0.4em]"
                    />
                    <Button className="w-full h-11 font-bold" type="submit" disabled={loading || code.length < 6}>
                        {loading ? <><Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" /> Verifica…</> : 'Accedi con il codice'}
                    </Button>
                </form>
                <Button variant="ghost" onClick={() => { setSent(false); setCode('') }} className="w-full">
                    Torna indietro
                </Button>
            </div>
          ) : (
            <div className="space-y-4">
                
                {/* PULSANTE GOOGLE */}
                <Button 
                    variant="outline" 
                    className="w-full h-11 font-bold flex gap-2 items-center justify-center" 
                    onClick={handleGoogleLogin}
                    disabled={loading || googleLoading}
                >
                    {googleLoading ? (
                        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                    ) : (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                            <path d="M12.0003 20.45c-4.6667 0-8.45-3.7833-8.45-8.45 0-4.6667 3.7833-8.45 8.45-8.45 2.2833 0 4.35 0.8333 5.95 2.2167l-3.2167 3.2166c-0.7166-0.6833-1.6333-1.0833-2.7333-1.0833-2.3167 0-4.2 1.8833-4.2 4.2s1.8833 4.2 4.2 4.2c2.1 0 3.8667-1.4 4.1334-3.35h-4.1334v-3.6667h8.4167c0.0833 0.6 0.1333 1.2167 0.1333 1.8667 0 4.95-3.3 8.45-8.55 8.45z" fill="currentColor" />
                        </svg>
                    )}
                    Accedi con Google
                </Button>

                <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                        <span className="w-full border-t" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-card px-2 text-muted-foreground">
                            Oppure via Email
                        </span>
                    </div>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                    <div className="space-y-2">
                        <Label className="sr-only" htmlFor="login-email">Email</Label>
                        <Input 
                            id="login-email"
                            name="email"
                            type="email" 
                            placeholder="nome@esempio.com" 
                            value={email} 
                            onChange={(e) => setEmail(e.target.value)} 
                            autoComplete="email"
                            required
                            className="h-11 text-center font-medium"
                        />
                    </div>
                    
                    <Button className="w-full h-11 font-bold text-base shadow-lg shadow-primary/20" type="submit" disabled={loading || googleLoading}>
                        {loading ? (
                            <><Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" /> Invio…</>
                        ) : (
                            'Invia link di accesso'
                        )}
                    </Button>
                </form>
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  )
}
