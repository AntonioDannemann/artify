import { redirect } from "next/navigation";

// The map is the home screen now; keep old links working.
export default function MapPage() {
  redirect("/");
}
