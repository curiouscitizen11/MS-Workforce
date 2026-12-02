import type { Metadata } from "next"
import { InductionForm } from "@/components/portal/InductionForm"
import { Heading } from "@/components/portal/ui"
import { INDUCTION_FITNESS_LINE } from "@/lib/portal/fitness"
import { INDUCTION_VERSION, QUESTIONS, publicQuiz } from "@/lib/portal/induction"
import { requireUser } from "@/lib/portal/session"
import Link from "next/link"

export const metadata: Metadata = { title: "Safety basics" }

export default async function InductionPage() {
  const { worker } = await requireUser()
  if (!worker.onboardingSubmitted) {
    return (
      <div className="space-y-4">
        <Heading kicker="Induction" title="Finish onboarding first" />
        <Link href="/portal/onboarding" className="pill pill-teal w-full">
          Go to onboarding
        </Link>
      </div>
    )
  }
  if (worker.inductionPassed) {
    return (
      <div className="space-y-4">
        <Heading kicker="Induction" title="You're done" text={"Passed " + worker.inductionPassed + " · score " + worker.inductionScore + " of " + (worker.inductionVersion === INDUCTION_VERSION ? QUESTIONS.length : 8) + " · " + worker.inductionVersion} />
        <p className="text-sm leading-relaxed">{INDUCTION_FITNESS_LINE}</p>
        <Link href="/portal" className="pill pill-teal w-full">
          Back home
        </Link>
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <Heading kicker="Induction" title={"Safety basics " + INDUCTION_VERSION} text="Read each question and tap the answer. You can try again." />
      <InductionForm questions={publicQuiz()} name={worker.name} />
    </div>
  )
}
