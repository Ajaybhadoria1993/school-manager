import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap py-24 text-center">
      <h1 className="h2">This page is not here</h1>
      <p className="lead mt-3">The address may have changed.</p>
      <Link href="/" className="btn btn-primary mt-6">Go to the home page</Link>
    </div>
  );
}
