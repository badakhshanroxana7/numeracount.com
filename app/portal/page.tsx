import Brand from "@/app/components/brand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FileText, FolderOpen, LockKeyhole, ShieldCheck } from "lucide-react";
import { getIdentity } from "@/lib/auth";
import { adminClient } from "@/lib/supabase";
import AddClient from "./add-client";

export const dynamic = "force-dynamic";

export default async function PortalPage() {
  const actor = await getIdentity();
  if (!actor) redirect("/login");
  if (actor.requiresMfa) redirect("/auth/mfa");
  const admin = adminClient();
  const query = admin.from("clients").select("id,name,email,created_at").order("created_at", { ascending: false });
  const { data: clients, error } = actor.role === "staff" ? await query : await query.eq("auth_user_id", actor.id);
  return <main className="portal-layout"><aside className="portal-sidebar"><Brand/><div className="sidebar-section">WORKSPACE</div><div className="sidebar-link active"><FolderOpen size={18}/> Documents</div><div className="sidebar-bottom">{actor.role === "staff" && <Link href="/auth/mfa" className="sidebar-link">Security &amp; MFA</Link>}<div className="sidebar-secure"><ShieldCheck size={20}/><div><strong>Private workspace</strong><span>Only authorized people can access your files.</span></div></div><form action="/api/auth/signout" method="post"><button className="signout-button">Sign out</button></form></div></aside><div className="portal-content"><header className="portal-header"><span>Client portal</span><span className="user-pill">{actor.email.slice(0,1).toUpperCase()}</span></header><div className="portal-main" id="main-content" tabIndex={-1}><div className="portal-welcome"><span className="section-kicker">YOUR WORKSPACE</span><h1>{actor.role === "staff" ? "Client spaces" : "Your documents"}</h1><p>{actor.role === "staff" ? "Manage private spaces and exchange documents with your clients." : "Your private space for sharing documents with the NumeraCount team."}</p></div>{actor.role === "staff" && !actor.mfaEnrolled && <div className="mfa-setup-notice"><strong>Protect your staff account</strong><p>Set up an authenticator app, verify a code, and add a backup authenticator before staff-wide enforcement is turned on.</p><Link className="text-link" href="/auth/mfa">Set up staff MFA <ArrowRight size={16} aria-hidden="true"/></Link></div>}{actor.role === "staff" && <AddClient/>}{error ? <div className="notice-card">Unable to load spaces. Check the database setup.</div> : clients?.length ? <div className="client-grid">{clients.map((client) => <Link className="client-card" key={client.id} href={`/portal/${client.id}`}><span className="client-icon"><FolderOpen size={26}/></span><h2>{client.name}</h2><p>{client.email}</p><span className="client-card-link">Open space <ArrowRight size={17}/></span></Link>)}</div> : <div className="empty-state"><div className="empty-icon"><FileText size={32}/></div><h2>{actor.role === "staff" ? "No client spaces yet" : "Your space is being prepared"}</h2><p>{actor.role === "staff" ? "Create a client space to begin securely exchanging documents." : "Contact your NumeraCount team if you need access to a document space."}</p></div>}<div className="portal-assurance"><LockKeyhole size={17}/> Your documents are restricted to you and authorized staff.</div></div></div></main>;
}
