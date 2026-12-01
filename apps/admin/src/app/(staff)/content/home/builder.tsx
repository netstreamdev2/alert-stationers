"use client";

import {
  defaultHome,
  homeDocumentSchema,
  newSectionTemplates,
  sectionCatalogue,
  type HomeDocument,
  type HomeSection,
  type HomeSectionType,
} from "@alert/content";
import { formatDateTimeSA } from "@alert/core/time";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { HistoryIcon, PlusIcon } from "@/components/icons";
import { Button, TextField } from "@/components/ui";
import { cn } from "@/lib/cn";
import { listHomeVersions, publishHome, restoreHome, saveHomeDraft, type VersionRow } from "./actions";
import { Preview } from "./preview";
import { SectionEditor, type EditorOptions } from "./section-editor";
import { SectionList } from "./section-list";

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

export interface BuilderProps {
  initialDoc: HomeDocument;
  initialRevision: number;
  initialPreviewToken: string | null;
  published: { version: number; at: string } | null;
  webOrigin: string;
  options: EditorOptions;
}

const newId = (type: HomeSectionType) => `${type.toLowerCase()}-${Math.random().toString(36).slice(2, 7)}`;

/** Where each schema issue belongs: section index → field path within the section → message. */
function indexIssues(doc: HomeDocument) {
  const result = homeDocumentSchema.safeParse(doc);
  const bySection = new Map<number, Map<string, string>>();
  const general: string[] = [];
  if (!result.success) {
    for (const issue of result.error.issues) {
      const [root, index, ...rest] = issue.path;
      if (root === "sections" && typeof index === "number") {
        const fields = bySection.get(index) ?? new Map<string, string>();
        const key = rest.join(".");
        if (!fields.has(key)) fields.set(key, issue.message);
        bySection.set(index, fields);
      } else {
        general.push(issue.message);
      }
    }
  }
  return { valid: result.success, bySection, general };
}

export function Builder({ initialDoc, initialRevision, initialPreviewToken, published: initialPublished, webOrigin, options }: BuilderProps) {
  const router = useRouter();
  const [doc, setDoc] = useState(initialDoc);
  const [selectedId, setSelectedId] = useState<string | null>(initialDoc.sections[0]?.id ?? null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [revision, setRevision] = useState(initialRevision);
  const [previewToken, setPreviewToken] = useState(initialPreviewToken);
  const [published, setPublished] = useState(initialPublished);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishNote, setPublishNote] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<VersionRow[] | null>(null);

  // Autosave plumbing: one save at a time, always of the newest document.
  const latest = useRef(doc);
  const revisionRef = useRef(initialRevision);
  const saving = useRef(false);
  const queued = useRef(false);
  const dirty = useRef(false);

  const issues = useMemo(() => indexIssues(doc), [doc]);
  const errorSections = useMemo(() => new Set(issues.bySection.keys()), [issues]);
  const selectedIndex = doc.sections.findIndex((s) => s.id === selectedId);
  const selected = selectedIndex >= 0 ? doc.sections[selectedIndex] : undefined;

  async function save() {
    if (saving.current) {
      queued.current = true;
      return;
    }
    saving.current = true;
    setSaveState("saving");
    const body = latest.current;
    const result = await saveHomeDraft(body, revisionRef.current);
    saving.current = false;
    if (!result.ok) {
      setSaveState(result.conflict ? "conflict" : "error");
      setMessage(result.error);
      return;
    }
    revisionRef.current = result.data.revision;
    setRevision(result.data.revision);
    setPreviewToken(result.data.previewToken);
    if (queued.current || latest.current !== body) {
      queued.current = false;
      void save();
    } else {
      dirty.current = false;
      setSaveState("saved");
      setMessage(null);
    }
  }

  function update(next: HomeDocument) {
    latest.current = next;
    dirty.current = true;
    setDoc(next);
    setSaveState((state) => (state === "conflict" ? state : "dirty"));
  }

  // Save shortly after the last change.
  useEffect(() => {
    if (!dirty.current || saveState === "conflict") return;
    const timer = setTimeout(() => void save(), 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save reads refs; rerun only when the document changes
  }, [doc]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current || saving.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const setSection = (index: number, section: HomeSection) =>
    update({ sections: doc.sections.map((s, i) => (i === index ? section : s)) });

  function reorder(from: number, to: number) {
    const sections = [...doc.sections];
    const [moved] = sections.splice(from, 1);
    if (!moved) return;
    sections.splice(to, 0, moved);
    update({ sections });
  }

  function addSection(type: HomeSectionType) {
    const template = newSectionTemplates[type]?.() ?? defaultHome.sections.find((s) => s.type === type);
    if (!template) return;
    const section = { ...structuredClone(template), id: newId(type), hidden: false } as HomeSection;
    const at = selectedIndex >= 0 ? selectedIndex + 1 : doc.sections.length;
    const sections = [...doc.sections];
    sections.splice(Math.max(at, doc.sections[0]?.type === "hero" ? 1 : 0), 0, section);
    update({ sections });
    setSelectedId(section.id);
  }

  function duplicate(index: number) {
    const source = doc.sections[index];
    if (!source || source.type === "hero") return;
    const copy = { ...structuredClone(source), id: newId(source.type) };
    const sections = [...doc.sections];
    sections.splice(index + 1, 0, copy);
    update({ sections });
    setSelectedId(copy.id);
  }

  function remove(index: number) {
    const section = doc.sections[index];
    if (!section || section.type === "hero") return;
    if (!window.confirm(`Delete the "${sectionCatalogue[section.type].label}" section? You can undo this by restoring an earlier version.`)) return;
    update({ sections: doc.sections.filter((_, i) => i !== index) });
    if (section.id === selectedId) setSelectedId(doc.sections[index - 1]?.id ?? null);
  }

  async function publish() {
    setPublishing(true);
    setProblems([]);
    const result = await publishHome(revision, publishNote);
    setPublishing(false);
    if (!result.ok) {
      setMessage(result.error);
      setProblems(result.problems ?? []);
      return;
    }
    setPublishOpen(false);
    setPublishNote("");
    setPublished({ version: result.data.version, at: new Date().toISOString() });
    setToast(
      result.data.storeUpdated
        ? `Live. Version ${result.data.version} is on the store now.`
        : `Published version ${result.data.version}. The store couldn't be reached to refresh, so it may take up to an hour to show.`,
    );
  }

  async function openHistory() {
    setVersions(null);
    historyDialog.current?.showModal();
    setVersions(await listHomeVersions());
  }

  async function restore(version: number) {
    if (!window.confirm(`Put version ${version} back on the live store? Your current draft will be replaced by it.`)) return;
    const result = await restoreHome(version);
    historyDialog.current?.close();
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setToast(`Version ${version} is live again, as version ${result.data.version}.`);
    router.refresh();
  }

  const statusText: Record<SaveState, string> = {
    saved: revision > 0 ? "All changes saved" : "No changes yet",
    dirty: "Unsaved changes",
    saving: "Saving…",
    error: "Not saved",
    conflict: "Someone else changed this page",
  };
  const canPublish = saveState === "saved" && revision > 0 && issues.valid;
  const previewSrc = previewToken ? `${webOrigin}/preview/home?t=${encodeURIComponent(previewToken)}` : null;

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3 lg:px-8">
        <div>
          <h1 className="type-display text-[1.5rem] font-extrabold leading-tight">Home page</h1>
          <p className="text-[13px] text-muted" role="status" aria-live="polite">
            <span className={cn(saveState === "error" || saveState === "conflict" ? "font-semibold text-error" : "")}>{statusText[saveState]}</span>
            {published ? ` · Live: version ${published.version}, ${formatDateTimeSA(published.at)}` : " · Not published yet: the store shows the built-in page"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {saveState === "conflict" ? (
            <Button variant="ink" onClick={() => window.location.reload()}>
              Reload their version
            </Button>
          ) : null}
          <Button variant="quiet" onClick={() => void openHistory()}>
            <HistoryIcon className="size-4" /> History
          </Button>
          <Button variant="primary" disabled={!canPublish} onClick={() => setPublishOpen(true)} title={issues.valid ? undefined : "Fix the sections marked “Needs attention” first"}>
            Publish
          </Button>
        </div>
      </header>

      {message ? (
        <div role="alert" className="border-b border-error/30 bg-error/10 px-5 py-2.5 text-[14px] font-semibold text-error lg:px-8">
          {message}
          {problems.length ? (
            <ul className="mt-1 list-disc pl-5 font-normal">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {publishOpen ? (
        <div className="border-b border-line bg-tint-blush px-5 py-4 lg:px-8">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[16rem] flex-1">
              <TextField label="What changed? (optional, for the history)" value={publishNote} onChange={setPublishNote} max={200} placeholder="e.g. January sale banner" />
            </div>
            <Button variant="quiet" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={publishing} onClick={() => void publish()}>
              {publishing ? "Publishing…" : "Publish to the live store"}
            </Button>
          </div>
          <p className="mt-2 text-[13px] text-ink-soft">Shoppers see it straight away, on the website and in the app.</p>
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="Sections" className="min-h-0 overflow-y-auto border-b border-line p-4 lg:border-b-0 lg:border-r">
          <SectionList
            sections={doc.sections}
            selectedId={selectedId}
            errorSections={errorSections}
            onSelect={setSelectedId}
            onReorder={reorder}
            onToggleHidden={(i) => {
              const s = doc.sections[i];
              if (s) setSection(i, { ...s, hidden: !s.hidden });
            }}
            onDuplicate={duplicate}
            onDelete={remove}
          />
          <details className="mt-4 rounded-2xl bg-ink/[0.03] p-3">
            <summary className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold">
              <PlusIcon className="size-4 text-pink" /> Add a section
            </summary>
            <ul className="mt-3 space-y-1">
              {(Object.keys(sectionCatalogue) as HomeSectionType[])
                .filter((type) => sectionCatalogue[type].addable)
                .map((type) => (
                  <li key={type}>
                    <button type="button" onClick={() => addSection(type)} className="w-full rounded-xl px-3 py-2 text-left hover:bg-surface">
                      <span className="block text-[14px] font-semibold">{sectionCatalogue[type].label}</span>
                      <span className="block text-[12px] text-muted">{sectionCatalogue[type].hint}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </details>
        </section>

        <section aria-label="Edit section" className="min-h-0 overflow-y-auto border-b border-line p-5 lg:border-b-0 lg:border-r lg:p-7">
          {selected ? (
            <SectionEditor
              key={selected.id}
              section={selected}
              set={(section) => setSection(selectedIndex, section)}
              errorFor={(path) => issues.bySection.get(selectedIndex)?.get(path)}
              options={options}
            />
          ) : (
            <p className="text-[14px] text-muted">Choose a section to edit it.</p>
          )}
          {issues.general.length ? <p className="mt-4 text-[13px] font-semibold text-error">{issues.general[0]}</p> : null}
        </section>

        <section aria-label="Preview" className="min-h-[36rem] p-4 lg:min-h-0">
          <Preview src={previewSrc} />
        </section>
      </div>

      {toast ? (
        <div role="status" className="fixed inset-x-4 bottom-4 z-20 mx-auto max-w-md rounded-2xl bg-ink px-5 py-3.5 text-[14px] font-semibold text-paper shadow-lift">
          {toast}
        </div>
      ) : null}

      <dialog
        ref={historyDialog}
        aria-labelledby="history-title"
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-card bg-surface p-0 text-ink shadow-lift backdrop:bg-ink/40"
      >
        <div className="p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 id="history-title" className="type-display text-2xl font-extrabold">
              Published versions
            </h2>
            <Button variant="quiet" onClick={() => historyDialog.current?.close()}>
              Close
            </Button>
          </div>
          {versions === null ? (
            <p className="mt-4 text-[14px] text-muted" aria-busy="true">
              Loading…
            </p>
          ) : versions.length === 0 ? (
            <p className="mt-4 text-[14px] text-muted">Nothing published yet.</p>
          ) : (
            <ol className="mt-4 max-h-[60vh] divide-y divide-line overflow-y-auto">
              {versions.map((v) => (
                <li key={v.version} className="flex items-center gap-3 py-3">
                  <span className="type-accent w-10 text-[1.5rem] text-pink">{v.version}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{v.note ?? "No note"}</span>
                    <span className="block text-[12px] text-muted">
                      {v.by} · {formatDateTimeSA(v.createdAt)}
                      {published?.version === v.version ? " · live now" : ""}
                    </span>
                  </span>
                  {published?.version === v.version ? null : (
                    <Button variant="outline" onClick={() => void restore(v.version)}>
                      Restore
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </dialog>
    </div>
  );
}
