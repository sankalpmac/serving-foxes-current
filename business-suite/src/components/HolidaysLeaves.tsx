import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";

const LEAVE_TYPES = ["Annual leave", "Sick leave", "Unpaid leave", "Half day", "Other"];
const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function HolidaysLeaves() {
  const qc = useQueryClient();
  const holidays = useQuery({
    queryKey: ["company-holidays"],
    queryFn: async () => {
      const { data, error } = await supabase.from("company_holidays").select("id, holiday_date, name, note").order("holiday_date");
      if (error) throw error;
      return data;
    },
  });
  const leaves = useQuery({
    queryKey: ["member-leaves"],
    queryFn: async () => {
      const { data, error } = await supabase.from("member_leaves").select("id, user_id, start_date, end_date, leave_type, note").order("start_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const members = useQuery({
    queryKey: ["leave-members"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name").eq("status", "approved").order("full_name");
      if (error) throw error;
      return data;
    },
  });
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.full_name ?? "Member";

  const [h, setH] = useState({ date: "", name: "", note: "" });
  const [l, setL] = useState({ user: "", start: "", end: "", type: "Annual leave", note: "" });

  const addHoliday = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("company_holidays").insert({ holiday_date: h.date, name: h.name.trim(), note: h.note.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => { setH({ date: "", name: "", note: "" }); toast.success("Holiday added"); void qc.invalidateQueries({ queryKey: ["company-holidays"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const addLeave = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("member_leaves").insert({ user_id: l.user, start_date: l.start, end_date: l.end || l.start, leave_type: l.type, note: l.note.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => { setL({ user: "", start: "", end: "", type: "Annual leave", note: "" }); toast.success("Leave added"); void qc.invalidateQueries({ queryKey: ["member-leaves"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async ({ table, id }: { table: "company_holidays" | "member_leaves"; id: string }) => {
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["company-holidays"] }); void qc.invalidateQueries({ queryKey: ["member-leaves"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">Holiday list</h2>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
          <div><Label htmlFor="h-date">Date</Label><Input id="h-date" type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></div>
          <div><Label htmlFor="h-name">Holiday name</Label><Input id="h-name" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} placeholder="Christmas Day" /></div>
        </div>
        <Input aria-label="Holiday note" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} placeholder="Note (optional)" />
        <Button disabled={!h.date || !h.name.trim() || addHoliday.isPending} onClick={() => addHoliday.mutate()}>Add holiday</Button>
        <ul className="divide-y rounded-md border">
          {(holidays.data ?? []).map((x) => (
            <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-2">
              <div className="min-w-0"><p className="truncate font-medium">{x.name}</p><p className="text-sm text-muted-foreground">{fmt(x.holiday_date)}{x.note ? ` · ${x.note}` : ""}</p></div>
              <Button size="icon" variant="ghost" aria-label="Delete holiday" onClick={() => remove.mutate({ table: "company_holidays", id: x.id })}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
          {holidays.data?.length === 0 && <li className="p-3 text-sm text-muted-foreground">No holidays added yet.</li>}
        </ul>
      </section>

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">Leaves</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <div><Label>Member</Label>
            <Select value={l.user} onValueChange={(v) => setL({ ...l, user: v })}>
              <SelectTrigger aria-label="Member"><SelectValue placeholder="Choose member" /></SelectTrigger>
              <SelectContent>{(members.data ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.full_name ?? "Member"}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Leave type</Label>
            <Select value={l.type} onValueChange={(v) => setL({ ...l, type: v })}>
              <SelectTrigger aria-label="Leave type"><SelectValue /></SelectTrigger>
              <SelectContent>{LEAVE_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label htmlFor="l-start">From</Label><Input id="l-start" type="date" value={l.start} onChange={(e) => setL({ ...l, start: e.target.value })} /></div>
          <div><Label htmlFor="l-end">To</Label><Input id="l-end" type="date" min={l.start} value={l.end} onChange={(e) => setL({ ...l, end: e.target.value })} /></div>
        </div>
        <Input aria-label="Leave note" value={l.note} onChange={(e) => setL({ ...l, note: e.target.value })} placeholder="Note (optional)" />
        <Button disabled={!l.user || !l.start || (Boolean(l.end) && l.end < l.start) || addLeave.isPending} onClick={() => addLeave.mutate()}>Add leave</Button>
        <ul className="divide-y rounded-md border">
          {(leaves.data ?? []).map((x) => (
            <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-2">
              <div className="min-w-0"><p className="truncate font-medium">{nameOf(x.user_id)} · {x.leave_type}</p><p className="text-sm text-muted-foreground">{fmt(x.start_date)}{x.end_date !== x.start_date ? ` – ${fmt(x.end_date)}` : ""}{x.note ? ` · ${x.note}` : ""}</p></div>
              <Button size="icon" variant="ghost" aria-label="Delete leave" onClick={() => remove.mutate({ table: "member_leaves", id: x.id })}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
          {leaves.data?.length === 0 && <li className="p-3 text-sm text-muted-foreground">No leaves added yet.</li>}
        </ul>
      </section>
    </div>
  );
}
