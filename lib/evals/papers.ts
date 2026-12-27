// Made-up receipts, M-Pesa messages, bank slips and fee notes with known answers, for testing the
// evidence desk. Seeded, so the same papers come out every time. The development layouts were used
// while writing the rule reader; the held-back layouts were written afterwards and scored once.
// "Worn" papers have a few characters misread, as a poor scan would.
import { FIELDS, agree, fieldAgrees, ruleRead, type DocType, type Field, type Reading } from "@/lib/staff/evidence";
import { rng } from "@/lib/sim/queue";
import { rate } from "./stats";

export type PaperCase = { id: string; split: "dev" | "holdout"; worn: boolean; layout: string; text: string; truth: Reading };
const FIRST = ["Grace", "John", "Mary", "Hassan", "Peter", "Faith", "Daniel", "Zainab", "Brian", "Rose", "Paul", "Lucy"];
const LAST = ["Wanjiku", "Mutiso", "Akoth", "Abdi", "Omondi", "Chebet", "Kiprop", "Ali", "Otieno", "Mumbua", "Kamau", "Nyambura"];
const FIRMS = ["Kilonzo & Partners Advocates", "Maina Njeri Advocates", "Were & Co. Advocates", "Langat Law Advocates", "Farah Associates", "Ongeri Advocates"];
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
type V = { payer: string; firm: string; amount: number; y: number; m: number; d: number; ref: string };
const p2 = (n: number) => String(n).padStart(2, "0");
const money = (n: number) => n.toLocaleString("en-KE");

type Layout = { name: string; type: DocType; make: (v: V) => string; shows: Field[] };
export const DEV_LAYOUTS: Layout[] = [
  { name: "firm receipt", type: "receipt", shows: ["amount", "date", "payer", "payee", "ref"], make: (v) => `${v.firm}\nP.O. Box 1234, Nairobi\nOFFICIAL RECEIPT\nReceipt No: ${v.ref}\nDate: ${v.d} ${MON[v.m - 1]} ${v.y}\nReceived with thanks from ${v.payer}\nthe sum of KSh ${money(v.amount)}\nbeing legal fees\nSigned: ________` },
  { name: "m-pesa sent", type: "mobile_money", shows: ["amount", "date", "payee", "ref"], make: (v) => `${v.ref} Confirmed. Ksh${money(v.amount)}.00 sent to ${v.firm.toUpperCase()} 0712345678 on ${v.d}/${v.m}/${String(v.y).slice(2)} at 3:15 PM. New M-PESA balance is Ksh1,204.50. Transaction cost, Ksh105.00.` },
  { name: "deposit slip", type: "bank_slip", shows: ["amount", "date", "payer", "payee", "ref"], make: (v) => `CASH DEPOSIT SLIP\nBranch: Moi Avenue\nDate: ${p2(v.d)}/${p2(v.m)}/${v.y}\nAccount name: ${v.firm}\nAccount no: 0110998877\nDeposited by: ${v.payer}\nAmount: KES ${money(v.amount)}.00\nSlip No. ${v.ref}` },
  { name: "fee note", type: "fee_note", shows: ["amount", "date", "payer", "payee", "ref"], make: (v) => `${v.firm}\nFEE NOTE\nFee Note No. ${v.ref}\nDate: ${v.d} ${MON[v.m - 1]} ${v.y}\nClient: ${v.payer}\nTo our professional fees ... KSh ${money(Math.round(v.amount * 0.8))}\nDisbursements ... KSh ${money(v.amount - Math.round(v.amount * 0.8))}\nTotal due: KSh ${money(v.amount)}` },
];
export const HOLDOUT_LAYOUTS: Layout[] = [
  { name: "hand receipt book", type: "receipt", shows: ["amount", "date", "payer", "payee", "ref"], make: (v) => `CASH RECEIPT            No. ${v.ref}\n${v.firm}\nDated ${p2(v.d)}/${p2(v.m)}/${v.y}\nFrom: ${v.payer}\nAmount received KShs. ${money(v.amount)}/=\nFor: court case\nWith thanks` },
  { name: "m-pesa paybill", type: "mobile_money", shows: ["amount", "date", "payee", "ref"], make: (v) => `${v.ref} Confirmed. Ksh${money(v.amount)}.00 paid to ${v.firm}. for account FEES on ${v.d}/${v.m}/${String(v.y).slice(2)} at 10:02 AM New M-PESA balance is Ksh88.00.` },
  { name: "bank transfer advice", type: "bank_slip", shows: ["amount", "date", "payer", "payee", "ref"], make: (v) => `FUNDS TRANSFER ADVICE\nTransaction ID: ${v.ref}\nValue date: ${v.y}-${p2(v.m)}-${p2(v.d)}\nSender name: ${v.payer}\nBeneficiary: ${v.firm}\nKES ${money(v.amount)}.00\nCharges KES 50.00\nStatus: Completed` },
  { name: "invoice", type: "fee_note", shows: ["amount", "date", "payer", "payee", "ref"], make: (v) => `INVOICE ${v.ref}\n${v.firm}\n${MON[v.m - 1]} ${v.d}, ${v.y}\nBill to: ${v.payer}\nDrawing sale agreement KES ${money(Math.round(v.amount * 0.7))}\nAttendance at lands office KES ${money(v.amount - Math.round(v.amount * 0.7))}\nGRAND TOTAL KES ${money(v.amount)}\nPayable within 14 days` },
];

const SWAP: Record<string, string> = { "0": "O", "1": "l", "5": "S", "8": "B", O: "0", l: "1", e: "c", m: "rn" };
function wear(t: string, r: () => number): string {
  const at = [...t].map((c, i) => (SWAP[c] ? i : -1)).filter((i) => i >= 0);
  const n = 2 + Math.floor(r() * 3);
  const pick = new Set(Array.from({ length: n }, () => at[Math.floor(r() * at.length)]));
  return [...t].map((c, i) => (pick.has(i) ? SWAP[c] : c)).join("");
}

export function buildPapers(split: "dev" | "holdout", perLayout = 15): PaperCase[] {
  const r = rng(split === "dev" ? 41 : 97);
  const any = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  return (split === "dev" ? DEV_LAYOUTS : HOLDOUT_LAYOUTS).flatMap((l) =>
    Array.from({ length: perLayout }, (_, i) => {
      const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
      const code = Array.from({ length: 10 }, (_, k) => (k < 3 || k % 2 ? letters[Math.floor(r() * 24)] : String(2 + Math.floor(r() * 7)))).join("");
      const v: V = { payer: `${any(FIRST)} ${any(LAST)}`, firm: any(FIRMS), amount: (5 + Math.floor(r() * 400)) * 500, y: 2026, m: 1 + Math.floor(r() * 12), d: 1 + Math.floor(r() * 28), ref: l.type === "mobile_money" ? code : `${any(["RC", "FN", "SL", "TX"])}-${1000 + Math.floor(r() * 8999)}` };
      const worn = i % 3 === 2;
      const clean = l.make(v);
      const truth: Reading = { doc_type: l.type, amount: v.amount, date: `${v.y}-${p2(v.m)}-${p2(v.d)}`, payer: l.shows.includes("payer") ? v.payer : null, payee: v.firm, ref: v.ref };
      return { id: `${split}-${l.name.replace(/\W+/g, "-")}-${i + 1}`, split, worn, layout: l.name, text: worn ? wear(clean, r) : clean, truth };
    }),
  );
}

/** One reader against the truth, field by field. A blank is "left for the officer", not an error. */
export function scoreReader(cases: PaperCase[], read: (c: PaperCase) => Reading | null) {
  const rows = cases.map((c) => ({ c, got: read(c) })).filter((x): x is { c: PaperCase; got: Reading } => !!x.got);
  const per = FIELDS.map((f) => {
    const right = rows.filter(({ c, got }) => fieldAgrees(f, got, c.truth)).length;
    const wrong = rows.filter(({ c, got }) => got[f] != null && !fieldAgrees(f, got, c.truth)).length;
    return { field: f, right: rate(right, rows.length), wrong: rate(wrong, rows.length), blank: rows.length - right - wrong };
  });
  return { n: rows.length, fields: per, wrongValues: per.reduce((a, p) => a + p.wrong.k, 0), values: rows.length * FIELDS.length };
}
export { agree, ruleRead };
