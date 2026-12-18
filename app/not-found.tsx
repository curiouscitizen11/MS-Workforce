import Link from "next/link";
import type { Metadata } from "next";
import { ApplyForWorkLink } from "@/components/PublicActions";
import ReplySla from "@/components/ReplySla";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <section className="bg-navy text-white">
      <div className="wrap section-pad">
        <p className="kicker text-teal">404</p>
        <h1 className="display mt-4">This page isn&apos;t on the site.</h1>
        <p className="lede mt-5 text-body">
          The page you were after has moved or never existed. Try one of these
          instead.
        </p>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className="pill pill-teal w-full sm:w-auto">
            Home
          </Link>
          <Link href="/clients" className="pill pill-line w-full sm:w-auto">
            For builders
          </Link>
          <ApplyForWorkLink className="pill pill-line w-full sm:w-auto" />
        </div>
        <ReplySla className="mt-6" />
      </div>
    </section>
  );
}
