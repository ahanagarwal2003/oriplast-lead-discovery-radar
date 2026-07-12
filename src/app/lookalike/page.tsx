import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { LookalikeUploadForm } from "@/components/LookalikeUploadForm";

export const dynamic = "force-dynamic";

export default async function LookalikePage() {
  const seeds = await prisma.lookalikeSeedAccount.findMany({ orderBy: { uploadedAt: "desc" }, take: 200 });

  return (
    <div>
      <PageTitle
        title="Lookalike Account Campaigns"
        subtitle="Upload your best dealers, project customers, repeat buyers and export partners. Future campaigns will search for companies that look like them. (Matching is not built yet — this stores the seed list.)"
      />

      <LookalikeUploadForm />

      <SectionTitle>Seed accounts ({seeds.length})</SectionTitle>
      <Table headers={["Name", "Domain", "Geography", "Products", "Account type", "Notes", "Uploaded"]} empty={!seeds.length}>
        {seeds.map((s) => {
          const products: string[] = s.products ? JSON.parse(s.products) : [];
          return (
            <tr key={s.id} className="hover:bg-slate-50">
              <Td className="text-xs font-medium">{s.name}</Td>
              <Td className="text-xs">{s.domain ?? "—"}</Td>
              <Td className="text-xs">{s.geography ?? "—"}</Td>
              <Td className="max-w-52 text-xs">{products.join(", ") || "—"}</Td>
              <Td className="text-xs">{s.accountType ?? "—"}</Td>
              <Td className="max-w-44 text-xs text-slate-500">{s.notes ?? "—"}</Td>
              <Td className="text-xs">{new Date(s.uploadedAt).toLocaleDateString()}</Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
