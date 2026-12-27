import { scoreLetters } from "/home/claude/acc-clean/lib/evals/letters";
import { DEV_CASES, HOLDOUT_CASES, DEV_BANK, HOLDOUT_BANK } from "/home/claude/acc-clean/lib/evals/letters-data";
const rows = scoreLetters([...DEV_CASES, ...HOLDOUT_CASES], { dev: DEV_BANK, holdout: HOLDOUT_BANK });
for (const sp of ["dev","holdout"]) { const r = rows.filter(x=>x.split===sp); const p=r.filter(x=>x.plant); const c=r.filter(x=>!x.plant);
 console.log(sp, "caught", p.filter(x=>x.caught).length, "right rule", p.filter(x=>x.rightRule).length, "/", p.length, "false alarms", c.filter(x=>x.verdict!=="ok").length, "/", c.length); }
for (const r of rows) if (r.plant ? !r.rightRule : r.verdict!=="ok") console.log(r.id, r.verdict, "|", r.detail);
// spurious extra
