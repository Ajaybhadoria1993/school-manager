import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-10">
      <h1 className="text-3xl font-bold text-navy">This page is not here</h1>
      <p className="lead mt-3">Use the search box, or go back to the list of guides.</p>
      <Link href="/" className="btn btn-primary mt-6">All guides</Link>
    </div>
  );
}
