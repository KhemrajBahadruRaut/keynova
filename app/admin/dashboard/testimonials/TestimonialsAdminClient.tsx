"use client";

import { Segmented, Space, Badge, Rate } from "antd";

import {
  AdminButton,
  AdminCard,
  AdminEmpty,
  AdminLoading,
  AdminNotice as ToastNotice,
  AdminTag,
} from "@/app/admin/dashboard/_components/AdminUI";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  LoaderCircle,
  XCircle,
} from "lucide-react";


import type {
  AdminTestimonial,
  TestimonialStatus,
} from "@/lib/testimonial-types";

const LIST_ENDPOINT = "/api/admin/testimonials/get_admin_testimonials.php";
const UPDATE_ENDPOINT = "/api/admin/testimonials/update_testimonial_status.php";

const FILTERS: Array<{ label: string; value: "all" | TestimonialStatus }> = [
  { label: "All", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Declined", value: "declined" },
];

const STATUS_STYLES: Record<TestimonialStatus, string> = {
  pending: "bg-slate-50 text-slate-700 ring-slate-200",
  approved: "bg-slate-50 text-slate-700 ring-slate-200",
  declined: "bg-slate-50 text-slate-700 ring-slate-200",
};

type ApiPayload = {
  status?: string;
  message?: string;
  data?: AdminTestimonial[];
};

function formatDate(value: string) {
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return value;

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function StatusIcon({ status }: { status: TestimonialStatus }) {
  if (status === "approved") return <CheckCircle2 className="h-3.5 w-3.5" />;
  if (status === "declined") return <XCircle className="h-3.5 w-3.5" />;
  return <Clock3 className="h-3.5 w-3.5" />;
}

export default function TestimonialsAdminClient() {
  const router = useRouter();
  const [testimonials, setTestimonials] = useState<AdminTestimonial[]>([]);
  const [filter, setFilter] = useState<"all" | TestimonialStatus>("pending");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const isLoadingTestimonials = useRef(false);

  const loadTestimonials = useCallback(async () => {
    if (isLoadingTestimonials.current) return;
    isLoadingTestimonials.current = true;

    try {
      const response = await fetch(LIST_ENDPOINT, { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }

      const payload = (await response.json()) as ApiPayload;
      if (!response.ok || payload.status !== "success") {
        throw new Error(payload.message || "Unable to load testimonials.");
      }

      setTestimonials(payload.data || []);
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Unable to load testimonials.",
      );
    } finally {
      isLoadingTestimonials.current = false;
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => loadTestimonials(), 0);
    const refresh = window.setInterval(() => {
      if (!document.hidden) void loadTestimonials();
    }, 60_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(refresh);
    };
  }, [loadTestimonials]);

  const counts = useMemo(
    () => ({
      all: testimonials.length,
      pending: testimonials.filter((testimonial) => testimonial.status === "pending").length,
      approved: testimonials.filter((testimonial) => testimonial.status === "approved").length,
      declined: testimonials.filter((testimonial) => testimonial.status === "declined").length,
    }),
    [testimonials],
  );

  const filteredTestimonials = useMemo(
    () =>
      filter === "all"
        ? testimonials
        : testimonials.filter((testimonial) => testimonial.status === filter),
    [filter, testimonials],
  );

  const updateStatus = async (id: number, status: "approved" | "declined") => {
    setUpdatingId(id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(UPDATE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (response.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }

      const payload = (await response.json()) as ApiPayload;
      if (!response.ok || payload.status !== "success") {
        throw new Error(payload.message || "Unable to update the testimonial.");
      }

      setTestimonials((current) =>
        current.map((testimonial) =>
          testimonial.id === id
            ? {
              ...testimonial,
              status,
              reviewed_at: new Date().toISOString(),
            }
            : testimonial,
        ),
      );
      setNotice(payload.message || `Testimonial ${status}.`);
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update the testimonial.",
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#003251]">
            Administration
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#003251] sm:text-3xl">
            Testimonials
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review client submissions before they appear on the public website.
          </p>
        </div>
        <div className="flex w-fit items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-800">
          <Clock3 aria-hidden="true" className="h-4 w-4" />
          <span className="font-semibold">{counts.pending}</span>
          pending review
        </div>
      </div>

      <ToastNotice message={error} kind="error" />
      <ToastNotice message={notice} kind="success" />

      <AdminCard className="overflow-hidden rounded-xl border border-[#d1d5db] bg-white shadow-sm shadow-[#003251]/5">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <div className="overflow-x-auto"><Segmented value={filter} onChange={(value) => setFilter(value as typeof filter)} options={FILTERS.map(({ label, value }) => ({ value, label: <Space>{label}<Badge count={counts[value]} showZero color="#003251" /></Space> }))} /></div>
        </div>

        <div className="p-4 sm:p-6">
          {loading ? (
            <AdminLoading>Loading testimonials…</AdminLoading>
          ) : filteredTestimonials.length === 0 ? (
            <AdminEmpty>No {filter === "all" ? "" : `${filter} `}testimonials found.</AdminEmpty>
          ) : (
            <div className="space-y-4">
              {filteredTestimonials.map((testimonial) => (
                <AdminCard
                  key={testimonial.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-slate-300 sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-[#003251]">{testimonial.name}</h2>
                        <AdminTag
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ring-1 ring-inset ${STATUS_STYLES[testimonial.status]}`}
                        >
                          <StatusIcon status={testimonial.status} />
                          {testimonial.status}
                        </AdminTag>
                        <AdminTag className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                          {testimonial.client_type}
                        </AdminTag>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <a
                          href={`mailto:${testimonial.email}`}
                          className="text-[#003251] hover:underline"
                        >
                          {testimonial.email}
                        </a>
                        <span aria-hidden="true">•</span>
                        <time dateTime={testimonial.created_at}>
                          Submitted {formatDate(testimonial.created_at)}
                        </time>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      {testimonial.status !== "approved" && (
                        <AdminButton
                          type="button"
                          onClick={() => updateStatus(testimonial.id, "approved")}
                          disabled={updatingId !== null}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#003251] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#003251] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {updatingId === testimonial.id ? (
                            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                          )}
                          Approve
                        </AdminButton>
                      )}
                      {testimonial.status !== "declined" && (
                        <AdminButton
                          type="button"
                          danger
                          onClick={() => updateStatus(testimonial.id, "declined")}
                          disabled={updatingId !== null}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {updatingId === testimonial.id ? (
                            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                          ) : (
                            <XCircle aria-hidden="true" className="h-4 w-4" />
                          )}
                          Decline
                        </AdminButton>
                      )}
                    </div>
                  </div>

                  <Rate className="mt-4" disabled value={testimonial.rating} aria-label={`${testimonial.rating} out of 5 stars`} />
                  <blockquote className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                    “{testimonial.quote}”
                  </blockquote>
                </AdminCard>
              ))}
            </div>
          )}
        </div>
      </AdminCard>
    </>
  );
}
