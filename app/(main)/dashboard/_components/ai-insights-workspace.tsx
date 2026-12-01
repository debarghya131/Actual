"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import {
  BrainCircuit,
  Check,
  Clipboard,
  Eraser,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Save,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import {
  chatWithKubera,
  getKuberaInsights,
  type KuberaInsightsResult,
} from "@/app/actions/ai-insights";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import useFetch from "@/hooks/use-fetch";
import { showDemoModeToast } from "@/lib/demo-mode";
import { cn } from "@/lib/utils";

type InsightMode = "chat" | "insights";
type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type AccountOption = {
  id: string;
  name: string;
  balance?: number;
  isDefault?: boolean;
};

const starterPrompts = [
  "Where am I overspending this month?",
  "How should I improve my monthly budget?",
  "How can I save more consistently each month?",
];

const followUpPrompts = [
  "Give me one action I can take this week.",
  "Which category should I review first?",
  "Create a simple savings plan for me.",
];

const withDemoModeHint = (message: string) => `${message} Explore Try Demo mode.`;

function getMonthOptions() {
  const now = new Date();
  return Array.from({ length: 13 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1, 12);
    return {
      value: format(date, "yyyy-MM"),
      label: format(date, "MMMM yyyy"),
    };
  });
}

export default function AiInsightsWorkspace({
  demoMode = false,
  accounts = [],
}: {
  demoMode?: boolean;
  accounts?: AccountOption[];
}) {
  const [mode, setMode] = useState<InsightMode>("chat");
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), "yyyy-MM"));
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const monthOptions = useMemo(() => getMonthOptions(), []);
  const context = { monthKey: selectedMonth, accountId: selectedAccountId };

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3.5 xl:grid xl:h-full xl:min-h-0 xl:grid-cols-[minmax(18rem,21rem)_minmax(0,1fr)] xl:items-stretch xl:gap-5">
      <aside className="min-w-0 xl:h-full xl:min-h-0">
        <Card className="group relative flex min-w-0 overflow-hidden border-0 bg-[radial-gradient(circle_at_top,_rgba(217,163,59,0.28),_rgba(32,21,14,0.98)_44%,_rgba(19,13,10,1)_100%)] text-amber-50 shadow-[0_24px_70px_-40px_rgba(74,34,5,0.85)] xl:h-full">
          <CardContent className="relative flex min-h-0 flex-1 flex-col gap-3 p-3.5 min-[420px]:p-4 xl:justify-between xl:gap-4 xl:p-6">
            <div className="flex min-w-0 items-center gap-3 text-left xl:block xl:text-center">
              <div className="flex w-14 shrink-0 aspect-square items-center justify-center rounded-full border border-amber-300/35 bg-amber-300/5 shadow-[0_0_60px_rgba(245,158,11,0.12)] min-[420px]:w-16 xl:mx-auto xl:w-32">
                <Image src="/kuberlogo.webp" alt="Kubera logo" width={130} height={130} sizes="130px" className="h-[78%] w-[78%] object-contain" />
              </div>
              <div className="min-w-0">
                <p className="text-[9px] font-semibold uppercase tracking-[0.24em] text-amber-300/80 xl:mt-3 xl:text-[10px] xl:tracking-[0.3em]">Lord Kubera</p>
                <h2 className="mt-0.5 text-lg font-bold tracking-tight text-amber-50 xl:mt-1 xl:text-2xl">I Am Kubera</h2>
                <p className="mt-1 text-xs leading-relaxed text-amber-50/70 xl:mx-auto xl:mt-2 xl:max-w-[260px] xl:text-sm">Your personal finance guide for clearer spending, smarter savings, and sharper money decisions.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
              <ModeButton active={mode === "insights"} icon={BrainCircuit} label="Live insights" onClick={() => setMode("insights")} />
              <ModeButton active={mode === "chat"} icon={MessageSquareText} label="Chat with Kubera" onClick={() => setMode("chat")} />
            </div>
            <p className="hidden border-t border-amber-200/10 pt-3 text-center text-[11px] italic text-amber-100/50 xl:block">“Savings today become financial strength tomorrow.”</p>
          </CardContent>
        </Card>
      </aside>

      <Card className="flex min-w-0 flex-1 flex-col overflow-hidden border border-violet-100 bg-white/95 shadow-[0_20px_60px_-36px_rgba(91,33,182,0.22)] xl:min-h-0">
        <CardHeader className="border-b border-violet-100 px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700"><BrainCircuit className="h-4 w-4" /></div>
              <div><CardTitle className="text-base text-slate-950">{mode === "chat" ? "Chat with Kubera" : "Kubera Insights"}</CardTitle><p className="text-[11px] text-slate-500">Answers are scoped to the selected finance data.</p></div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="data-[size=default]:!h-9 h-9 min-w-0 rounded-xl border-violet-200 bg-violet-50/60 text-xs font-semibold text-violet-800 sm:min-w-[150px]"><SelectValue /></SelectTrigger>
                <SelectContent>{monthOptions.map((month) => <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                <SelectTrigger className="data-[size=default]:!h-9 h-9 min-w-0 rounded-xl border-violet-200 bg-violet-50/60 text-xs font-semibold text-violet-800 sm:min-w-[145px]"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All accounts</SelectItem>{accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col p-3 sm:p-4 xl:overflow-hidden">
          {mode === "chat" ? <ChatView context={context} demoMode={demoMode} /> : <InsightsView context={context} demoMode={demoMode} />}
        </CardContent>
      </Card>
    </div>
  );
}

function ModeButton({ active, icon: Icon, label, onClick }: { active: boolean; icon: LucideIcon; label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={cn("flex min-h-10 items-center justify-center rounded-xl border px-2 py-2 text-center transition xl:min-h-12 xl:justify-between xl:px-3 xl:py-2.5 xl:text-left", active ? "border-amber-400/40 bg-amber-400/15 text-amber-100" : "border-amber-100/10 bg-white/4 text-amber-50/75 hover:bg-white/8")}><span className="flex min-w-0 items-center gap-1.5 xl:gap-2.5"><span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg xl:h-8 xl:w-8", active ? "bg-amber-300/20 text-amber-200" : "bg-white/8 text-amber-100/70")}><Icon className="h-3.5 w-3.5 xl:h-4 xl:w-4" /></span><span className="truncate text-[11px] font-semibold xl:text-sm">{label}</span></span>{active ? <span className="hidden h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400 xl:block" /> : null}</button>;
}

function ChatView({ context, demoMode }: { context: { monthKey: string; accountId: string }; demoMode: boolean }) {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([{
    id: "welcome",
    role: "assistant",
    content: "I’m Kubera. Ask about spending, savings, budgets, or category-wise analysis. I’ll use only the month and account selected above.",
  }]);
  const [savedMessages, setSavedMessages] = useState<ChatMessage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const { loading, fn: sendKuberaMessage } = useFetch(chatWithKubera);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [loading, messages]);

  const submitMessage = async (messageText: string) => {
    const trimmedMessage = messageText.trim();
    if (!trimmedMessage || loading) return;
    if (demoMode) { showDemoModeToast("chatting with Kubera"); return; }
    const nextMessages = [...messages, { id: crypto.randomUUID(), role: "user" as const, content: trimmedMessage }];
    setMessages(nextMessages); setDraft("");
    try {
      const result = await sendKuberaMessage({
        message: trimmedMessage,
        history: messages.slice(-5).map(({ role, content }) => ({ role, content })),
        context,
      });
      setMessages([...nextMessages, { id: crypto.randomUUID(), role: "assistant", content: result.reply }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "I couldn’t answer that right now.";
      toast.error(withDemoModeHint(message));
      setMessages([...nextMessages, { id: crypto.randomUUID(), role: "assistant", content: "I couldn’t answer that right now. Please try again in a moment." }]);
    }
  };

  const copyMessage = async (message: ChatMessage) => {
    try { await navigator.clipboard.writeText(message.content); setCopiedId(message.id); setTimeout(() => setCopiedId(null), 1500); } catch { toast.error("Could not copy this response."); }
  };

  const saveMessage = (message: ChatMessage) => {
    setSavedMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
    toast.success("Insight saved for this browser session");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void submitMessage(draft); };

  return <div className="flex min-h-[480px] flex-1 flex-col gap-3 sm:min-h-[560px] xl:min-h-0">
    <div className="rounded-2xl border border-violet-100 bg-violet-50/45 p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-slate-900">Ask with context</p><p className="text-[11px] text-slate-500">Kubera uses the selected month and account. It does not use bank credentials.</p></div><Button type="button" variant="ghost" onClick={() => setMessages((current) => current.slice(0, 1))} className="h-8 self-start text-xs text-slate-600 hover:bg-white"><Eraser className="mr-1.5 h-3.5 w-3.5" />Clear chat</Button></div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">{starterPrompts.map((prompt) => <button key={prompt} type="button" onClick={() => void submitMessage(prompt)} disabled={loading} className="rounded-xl border border-violet-200 bg-white px-3 py-2 text-left text-xs font-semibold leading-4 text-violet-950 transition hover:bg-violet-50 disabled:opacity-50"><Sparkles className="mr-1 inline h-3 w-3 text-violet-500" />{prompt}</button>)}</div>
    </div>
    <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-violet-100 bg-white p-3 sm:p-4">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 modern-scrollbar">
        {messages.map((message) => <div key={message.id} className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}><div className={cn("max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed sm:max-w-[82%] sm:text-sm", message.role === "user" ? "rounded-br-xs bg-violet-700 text-white" : "rounded-bl-xs border border-violet-100 bg-violet-50/70 text-violet-950")}><p className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-70">{message.role === "user" ? "You" : "Kubera"}</p><p className="whitespace-pre-wrap break-words">{message.content}</p>{message.role === "assistant" ? <div className="mt-2 flex gap-1 border-t border-violet-200/70 pt-2"><Button type="button" variant="ghost" size="sm" onClick={() => void copyMessage(message)} className="h-7 px-2 text-[10px] text-violet-700 hover:bg-white">{copiedId === message.id ? <Check className="mr-1 h-3 w-3" /> : <Clipboard className="mr-1 h-3 w-3" />}{copiedId === message.id ? "Copied" : "Copy"}</Button><Button type="button" variant="ghost" size="sm" onClick={() => saveMessage(message)} className="h-7 px-2 text-[10px] text-violet-700 hover:bg-white"><Save className="mr-1 h-3 w-3" />Save</Button></div> : null}</div></div>)}
        {loading ? <div className="flex justify-start"><div className="flex items-center gap-2 rounded-2xl border border-violet-100 bg-violet-50/70 px-3.5 py-2.5 text-xs text-violet-950"><Loader2 className="h-3.5 w-3.5 animate-spin text-violet-700" />Kubera is analysing your finances…</div></div> : null}
        <div ref={bottomRef} />
      </div>
      {messages.some((message) => message.role === "assistant") && !loading ? <div className="mt-2 grid gap-1.5 sm:flex sm:flex-wrap">{followUpPrompts.map((prompt) => <button key={prompt} type="button" onClick={() => void submitMessage(prompt)} className="truncate rounded-full border border-violet-200 px-2.5 py-1 text-left text-[10px] font-medium text-violet-700 hover:bg-violet-50">{prompt}</button>)}</div> : null}
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2 border-t border-violet-50 pt-3"><Input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={demoMode ? "Demo mode is read-only." : "Ask Kubera about your selected finances…"} className="h-10 flex-1 rounded-xl border-violet-200 bg-violet-50/40 text-sm" disabled={loading || demoMode} /><Button type="submit" disabled={loading || !draft.trim() || demoMode} className="h-10 rounded-xl bg-violet-700 px-4 text-xs text-white hover:bg-violet-800">Send</Button></form>
    </div>
    {savedMessages.length > 0 ? <p className="text-[11px] text-slate-500">{savedMessages.length} response{savedMessages.length === 1 ? "" : "s"} saved in this browser session.</p> : null}
  </div>;
}

function InsightsView({ context, demoMode }: { context: { monthKey: string; accountId: string }; demoMode: boolean }) {
  const { data, loading, error, fn: loadInsights } = useFetch(getKuberaInsights);
  useEffect(() => {
    if (!demoMode) void loadInsights(context);
    // useFetch intentionally returns a fresh action function each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.accountId, context.monthKey, demoMode]);
  const result = data as KuberaInsightsResult | undefined;
  const accountLabel = result?.context.accountName ?? "All accounts";

  if (demoMode) return <InsightsPlaceholder title="Live insights are available after sign-in" detail="Demo mode keeps your financial information read-only." />;
  if (loading && !result) return <InsightsLoading />;
  if (error && !result) return <InsightsPlaceholder title="Couldn’t load insights" detail={error.message} retry={() => void loadInsights(context)} />;
  if (!result || result.isEmpty) return <InsightsPlaceholder title="No completed transactions in this scope" detail="Choose a different month or account, or add transactions to generate data-backed insights." />;

  return <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1 modern-scrollbar"><div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-100 bg-violet-50/50 px-3 py-2 text-[11px] text-violet-900"><span>Based on <strong>{result.context.transactionCount}</strong> completed transactions</span><span>{result.context.rangeLabel} · {accountLabel}</span></div><div className="grid gap-3 sm:grid-cols-2">{result.insights.map((insight) => <InsightCard key={insight.id} {...insight} />)}</div><div className="rounded-2xl border border-violet-100 bg-white p-3.5"><p className="text-sm font-semibold text-slate-900">Ask a follow-up</p><p className="mt-1 text-xs text-slate-500">Switch to Chat with Kubera to turn any insight into a practical plan.</p></div></div>;
}

function InsightCard({ title, value, detail, tone }: KuberaInsightsResult["insights"][number]) {
  const classes = { rose: "border-rose-100 bg-rose-50/45", amber: "border-amber-100 bg-amber-50/45", emerald: "border-emerald-100 bg-emerald-50/45", violet: "border-violet-100 bg-violet-50/45" }[tone];
  return <div className={cn("rounded-2xl border p-4", classes)}><p className="text-xs font-semibold text-slate-700">{title}</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{value}</p><p className="mt-1.5 text-xs leading-5 text-slate-600">{detail}</p></div>;
}

function InsightsLoading() { return <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-36 animate-pulse rounded-2xl border border-violet-100 bg-violet-50/70" />)}</div>; }

function InsightsPlaceholder({ title, detail, retry }: { title: string; detail: string; retry?: () => void }) { return <div className="flex min-h-[320px] flex-1 flex-col items-center justify-center px-5 text-center"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-500"><BrainCircuit className="h-6 w-6" /></div><p className="mt-4 text-sm font-semibold text-slate-900">{title}</p><p className="mt-1 max-w-md text-xs leading-5 text-slate-500">{detail}</p>{retry ? <Button type="button" variant="outline" onClick={retry} className="mt-4 h-9 border-violet-200 text-xs text-violet-800"><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Try again</Button> : null}</div>; }
