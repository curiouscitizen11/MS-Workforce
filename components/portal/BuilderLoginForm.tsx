"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { checkBuilderEmailLoginCode, sendBuilderEmailLoginCode } from "@/app/portal/actions"
import { Field, Heading, fieldClass } from "@/components/portal/ui"
import { emailError, emailProblem } from "@/lib/portal/email"

export function BuilderLoginForm({
  mock,
  demos,
}: {
  mock: boolean
  demos: { name: string; email: string; hint: string }[]
}) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [devCode, setDevCode] = useState("")
  const [error, setError] = useState("")
  const [step, setStep] = useState<"email" | "code">("email")
  const [pending, start] = useTransition()
  const tried = useRef("")
  const busy = useRef(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  function submitCode(nextCode: string) {
    if (busy.current || !/^\d{6}$/.test(nextCode)) return
    busy.current = true
    setError("")
    start(async () => {
      const result = await checkBuilderEmailLoginCode(email, nextCode)
      if (!result.ok) {
        busy.current = false
        tried.current = ""
        setError(result.error)
        return
      }
      router.push(result.next)
      router.refresh()
    })
  }

  useEffect(() => {
    if (step !== "code" || !/^\d{6}$/.test(code) || tried.current === code) return
    tried.current = code
    submitCode(code)
    // submitCode closes over the latest email and router.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step])

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        setError("")
        if (step === "code") {
          submitCode(code)
          return
        }
        start(async () => {
          const emailIssue = emailError(emailProblem(email, email, true))
          if (emailIssue) {
            setError(emailIssue)
            return
          }
          const result = await sendBuilderEmailLoginCode(email.trim())
          if (!result.ok) {
            setError(result.error)
            return
          }
          setDevCode(result.devCode || "")
          setCode("")
          tried.current = ""
          setWait(30)
          setStep("code")
        })
      }}
    >
      <Heading
        kicker="Builder login"
        title={step === "code" ? "Check your email" : "Use your email"}
        text={
          step === "code"
            ? "Enter the 6-digit code we emailed you."
            : "We'll email a 6-digit code. This login is only for builder contacts."
        }
      />
      {step === "email" ? (
        <Field
          label="Email"
          name="email"
          type="text"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      ) : (
        <label className="block" htmlFor="code">
          <span className="text-sm font-semibold">6-digit code</span>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            className={fieldClass}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          {devCode ? (
            <span className="portal-banner mt-2 block text-sm">Demo code {devCode}</span>
          ) : (
            <span className="mt-2 block text-sm text-navy/70">We sent a code to your email. It lasts 10 minutes.</span>
          )}
        </label>
      )}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
      <button className="pill pill-teal w-full" type="submit" disabled={pending}>
        {pending ? "Please wait" : step === "code" ? "Log in" : "Send code"}
      </button>
      {step === "code" ? (
        <button
          type="button"
          className="pill pill-line w-full"
          disabled={pending || wait > 0}
          onClick={() => {
            setError("")
            start(async () => {
              const result = await sendBuilderEmailLoginCode(email.trim())
              if (!result.ok) {
                setError(result.error)
                return
              }
              setDevCode(result.devCode || "")
              setCode("")
              tried.current = ""
              setWait(30)
            })
          }}
        >
          {wait > 0 ? "Send again in " + wait + "s" : "Send again"}
        </button>
      ) : null}
      {step === "code" ? (
        <button
          type="button"
          className="min-h-12 w-full text-sm font-semibold text-teal-600"
          onClick={() => {
            setStep("email")
            setDevCode("")
            setError("")
            setCode("")
            tried.current = ""
          }}
        >
          Use a different email
        </button>
      ) : null}
      {mock && step === "email" ? (
        <div className="rounded-2xl bg-white p-3 text-sm">
          <p className="font-semibold">Demo builder logins</p>
          <ul className="mt-2 space-y-1 text-navy/80">
            {demos.map((demo) => (
              <li key={demo.email}>
                <button type="button" className="min-h-12 text-left font-semibold text-navy" onClick={() => setEmail(demo.email)}>
                  {demo.name} · {demo.email}
                </button>
                <span className="block text-xs">{demo.hint}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  )
}
