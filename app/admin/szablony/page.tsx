import { redirect } from "next/navigation";

export default function SzablonyPage() {
  redirect("/admin/konfiguracje?tab=szablony");
}
