"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Bath,
  BedDouble,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Hammer,
  MapPin,
  Maximize2,
  Navigation,
} from "lucide-react";
import {
  clearPropertyAccess,
  readPropertyAccess,
  type PropertyAccessVisitor,
  type StoredPropertyAccess,
} from "@/lib/property-access";
import {
  displayBuildingSize,
  displayPrice,
  fetchListingProperties,
  fetchProperty,
  PropertyRequestError,
  propertyUploadUrl,
  type PropertyRecord,
} from "@/lib/property-data";
import DocumentAccessModal from "./DocumentAccessModal";
import ContactField from "@/components/ui/ContactField";
import PhoneInput from "@/components/ui/PhoneInput";
import { phoneDigits } from "@/lib/phone";
import { useFormValidation } from "@/lib/use-form-validation";
import { CONTACT_FIELD_VALIDATORS } from "@/lib/validation";
import OptimizedImage from "@/components/ui/OptimizedImage";
import SaveHomeButton from "@/components/pages/propertycollection/SaveHomeButton";

const INQUIRY_FIELD_CLASS_NAME =
  "w-full border-b border-gray-300 pb-1.5 text-sm text-gray-700 placeholder:text-gray-400 focus:border-[#003251] focus:outline-none aria-invalid:border-red-500 aria-invalid:focus:border-red-500";

type AccessStatus = "checking" | "required" | "granted";
type InquiryFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  message: string;
  phone: string;
};

function prefilledInquiryForm(
  current: InquiryFormValues,
  visitor: PropertyAccessVisitor,
): InquiryFormValues {
  const nameParts = visitor.name.trim().split(/\s+/);
  const firstName = nameParts.shift() || "";
  const lastName = nameParts.join(" ");
  return {
    ...current,
    firstName: current.firstName || firstName,
    lastName: current.lastName || lastName,
    email: current.email || visitor.email,
    phone: current.phone || phoneDigits(visitor.phone),
  };
}
type InquiryStatus = {
  type: "success" | "error";
  message: string;
} | null;

interface PropertyDetailsPageProps {
  propertyId?: string;
  source?: string;
  adminMode?: boolean;
  initialAdminProperty?: PropertyRecord | null;
  initialAdminError?: string;
}

interface FactRow {
  label: string;
  value: string;
}

interface FactsSection {
  primary: FactRow[];
  secondary: FactRow[];
  highlights: string[];
}

function FactColumn({ rows }: { rows: FactRow[] }) {
  return (
    <div className="space-y-2 text-sm">
      {rows.map((row) => (
        <p key={row.label} className="text-gray-600">
          <span className="font-semibold text-[#003251]">{row.label}:</span>{" "}
          {row.value}
        </p>
      ))}
    </div>
  );
}

function FactsBlock({ heading, facts }: { heading: string; facts: FactsSection }) {
  return (
    <div>
      <h3 className="mb-3 text-base font-semibold text-[#003251]">{heading}</h3>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <FactColumn rows={facts.primary} />
        <FactColumn rows={facts.secondary} />
        <div className="text-sm text-gray-600">
          <span className="font-semibold text-[#003251]">Highlights:</span>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {facts.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}

function sourceDetails(source?: string) {
  if (source === "exclusive") {
    return { label: "Exclusive", href: "/exclusive" };
  }
  if (source === "grandliving") {
    return { label: "Grand Living", href: "/grandliving" };
  }
  return { label: "Property Listings", href: "/listing" };
}

function formatDate(value: string) {
  if (!value) return "Not listed";
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(date);
}

async function loadAuthorizedPropertyData(
  propertyId: string,
  source: string | undefined,
  accessToken: string,
  signal?: AbortSignal,
) {
  const destination = source === "exclusive" ? "off_market" : "listing";
  const [propertyResult, listingsResult] = await Promise.allSettled([
    fetchProperty(propertyId, accessToken, signal, source || "listing"),
    fetchListingProperties(destination, signal),
  ]);

  if (propertyResult.status === "rejected") throw propertyResult.reason;
  const selectedProperty = propertyResult.value;
  if (!selectedProperty) throw new Error("Property not found.");

  return {
    property: selectedProperty,
    listings:
      listingsResult.status === "fulfilled"
        ? listingsResult.value.filter(
            (item) => item.id !== selectedProperty.id,
          )
        : [],
  };
}

export default function PropertyDetailsPage({
  propertyId,
  source,
  adminMode = false,
  initialAdminProperty = null,
  initialAdminError = "",
}: PropertyDetailsPageProps) {
  const [property, setProperty] = useState<PropertyRecord | null>(null);
  const [similarListings, setSimilarListings] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(Boolean(propertyId));
  const [error, setError] = useState("");
  const [activeImage, setActiveImage] = useState(0);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showMoreFacts, setShowMoreFacts] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    message: "",
    phone: "",
  });
  const [formStatus, setFormStatus] = useState<InquiryStatus>(null);
  const { errors, validateField, validateForm, resetValidation } =
    useFormValidation(form, CONTACT_FIELD_VALIDATORS);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [carouselStart, setCarouselStart] = useState(0);
  const [mobileVisibleCount, setMobileVisibleCount] = useState(3);
  const [showDocumentModal, setShowDocumentModal] = useState(false);
  const [accessStatus, setAccessStatus] = useState<AccessStatus>("checking");
  const [verifiedVisitor, setVerifiedVisitor] =
    useState<PropertyAccessVisitor | null>(null);

  useEffect(() => {
    if (!propertyId) return;

    const controller = new AbortController();

    if (adminMode) {
      setVerifiedVisitor(null);

      if (!initialAdminProperty) {
        setProperty(null);
        setSimilarListings([]);
        setError(initialAdminError || "Unable to load this property.");
        setAccessStatus("granted");
        setLoading(false);
        return () => controller.abort();
      }

      setProperty(initialAdminProperty);
      setError("");
      setAccessStatus("granted");
      setLoading(false);

      fetchListingProperties(
        source === "exclusive" ? "off_market" : "listing",
        controller.signal,
      )
        .then((listings) => {
          setSimilarListings(
            listings.filter((item) => item.id !== initialAdminProperty.id),
          );
        })
        .catch(() => setSimilarListings([]))
        .finally(() => setLoading(false));

      return () => controller.abort();
    }

    const validationTimer = window.setTimeout(() => {
      const savedAccess = readPropertyAccess();

      if (!savedAccess) {
        setVerifiedVisitor(null);
        setAccessStatus("required");
        setLoading(false);
        return;
      }

      loadAuthorizedPropertyData(
        propertyId,
        source,
        savedAccess.token,
        controller.signal,
      )
        .then((loaded) => {
          setProperty(loaded.property);
          setSimilarListings(loaded.listings);
          setVerifiedVisitor(savedAccess.visitor);
          setForm((current) => prefilledInquiryForm(current, savedAccess.visitor));
          setError("");
          setAccessStatus("granted");
          setLoading(false);
        })
        .catch((requestError: unknown) => {
          if (
            requestError instanceof DOMException &&
            requestError.name === "AbortError"
          ) {
            return;
          }

          if (
            requestError instanceof PropertyRequestError &&
            requestError.status === 401
          ) {
            clearPropertyAccess();
            setVerifiedVisitor(null);
            setProperty(null);
            setError("");
            setAccessStatus("required");
          } else {
            setError(
              requestError instanceof Error
                ? requestError.message
                : "Unable to load this property.",
            );
            setProperty(null);
            setAccessStatus("granted");
          }
          setLoading(false);
        });
    }, 0);

    return () => {
      window.clearTimeout(validationTimer);
      controller.abort();
    };
  }, [adminMode, initialAdminError, initialAdminProperty, propertyId, source]);

  async function handleAccessVerified(access: StoredPropertyAccess) {
    if (!propertyId) return;

    setVerifiedVisitor(access.visitor);
    setForm((current) => prefilledInquiryForm(current, access.visitor));
    setAccessStatus("checking");
    setLoading(true);
    setError("");

    try {
      const loaded = await loadAuthorizedPropertyData(
        propertyId,
        source,
        access.token,
      );
      setProperty(loaded.property);
      setSimilarListings(loaded.listings);
      setAccessStatus("granted");
    } catch (requestError) {
      if (
        requestError instanceof PropertyRequestError &&
        requestError.status === 401
      ) {
        clearPropertyAccess();
        setVerifiedVisitor(null);
        setAccessStatus("required");
      } else {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load this property.",
        );
        setProperty(null);
        setAccessStatus("granted");
      }
    } finally {
      setLoading(false);
    }
  }

  const galleryImages = useMemo(() => {
    if (!property) return [];
    const files = property.images.length
      ? property.images
      : property.cover_image
        ? [property.cover_image]
        : [];
    return files.map(propertyUploadUrl).filter(Boolean);
  }, [property]);

  const visibleListings = similarListings.slice(carouselStart, carouselStart + 3);
  const mobileVisibleListings = similarListings.slice(0, mobileVisibleCount);
  const canScrollPrevious = carouselStart > 0;
  const canScrollNext = carouselStart + 3 < similarListings.length;
  const canLoadMoreListings = mobileVisibleCount < similarListings.length;
  const sourceInfo = sourceDetails(source);

  function updateField(field: keyof typeof form, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
    validateField(field);
    setFormStatus(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!property) return;

    setFormStatus(null);
    if (!validateForm()) return;
    if (!agreed) {
      setFormStatus({
        type: "error",
        message: "Please agree to the contact terms before submitting.",
      });
      return;
    }

    setFormSubmitting(true);
    setFormStatus(null);

    try {
      const apiBase = process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "");
      if (!apiBase) throw new Error("The inquiry service is not configured.");
      const savedAccess = readPropertyAccess();

      const response = await fetch(`${apiBase}/property/contact_inquiry.php`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(savedAccess ? { Authorization: `Bearer ${savedAccess.token}` } : {}),
        },
        body: JSON.stringify({
          property_id: property.id,
          name: `${form.firstName} ${form.lastName}`.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          message: form.message.trim(),
          consent: agreed,
        }),
      });

      let payload: {
        status?: string;
        message?: string;
      };

      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        throw new Error(
          response.ok
            ? "The inquiry service returned an invalid response."
            : `The inquiry service returned HTTP ${response.status}.`,
        );
      }

      if (!response.ok || payload.status !== "success") {
        throw new Error(payload.message || "The inquiry could not be sent.");
      }

      setForm({ firstName: "", lastName: "", email: "", message: "", phone: "" });
      resetValidation();
      setAgreed(false);
      setFormStatus({
        type: "success",
        message: payload.message || "Your inquiry has been sent.",
      });
    } catch (submissionError) {
      setFormStatus({
        type: "error",
        message:
          submissionError instanceof Error
            ? submissionError.message
            : "The inquiry could not be sent.",
      });
    } finally {
      setFormSubmitting(false);
    }
  }

  if (!propertyId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-6 pt-30 text-center">
        <div>
          <p className="text-gray-600">Select a property to view its details.</p>
          <Link
            href="/listing"
            className="mt-3 inline-block text-sm font-medium text-[#003251] hover:underline"
          >
            Browse property listings
          </Link>
        </div>
      </div>
    );
  }

  if (accessStatus === "checking" || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white pt-30">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#003251] border-t-transparent" />
          <p className="text-sm text-gray-500">Checking property access...</p>
        </div>
      </div>
    );
  }

  if (accessStatus === "required") {
    return (
      <>
        <div className="min-h-screen bg-white" aria-hidden="true" />
        <DocumentAccessModal
          propertyId={propertyId}
          propertyTitle="this property"
          documents={[]}
          open
          required
          source={source || "listing"}
          verifiedVisitor={null}
          onVerified={handleAccessVerified}
          onClose={() => undefined}
        />
      </>
    );
  }

  if (!property || error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-6 pt-30 text-center">
        <div>
          <p className="text-gray-600">{error || "Property not found."}</p>
          <Link
            href={sourceInfo.href}
            className="mt-3 inline-block text-sm font-medium text-[#003251] hover:underline"
          >
            Back to {sourceInfo.label}
          </Link>
        </div>
      </div>
    );
  }

  const description = property.description || "No description has been added for this property.";
  const descriptionPreview = description.length > 430 ? description.slice(0, 430).trimEnd() : description;
  const hasMoreDescription = descriptionPreview.length < description.length;
  const mapQuery =
    property.lat !== null && property.lng !== null
      ? `${property.lat},${property.lng}`
      : property.address;
  const encodedMapQuery = encodeURIComponent(mapQuery);
  const propertyFacts: FactsSection = {
    primary: [
      { label: "Units", value: property.units || "Not listed" },
      { label: "Year built", value: property.year_built || "Not listed" },
      { label: "Property type", value: property.property_type || "Not listed" },
    ],
    secondary: [
      {
        label: "Building size",
        value: displayBuildingSize(property.building_size),
      },
      { label: "Price", value: displayPrice(property.price) },
      { label: "Address", value: property.address || "Not listed" },
    ],
    highlights: property.highlights.length
      ? property.highlights
      : ["No highlights have been added"],
  };
  const listingFacts: FactsSection = {
    primary: [
      { label: "Agent", value: property.agent_name || "Not listed" },
      { label: "Agent title", value: property.agent_title || "Not listed" },
      { label: "Agent phone", value: property.agent_phone || "Not listed" },
    ],
    secondary: [
      { label: "Agent email", value: property.agent_email || "Not listed" },
      { label: "Listed", value: formatDate(property.created_at) },
      { label: "Documents", value: String(property.documents.length) },
    ],
    highlights: [property.title || property.address || "Property listing"],
  };

  return (
    <>
    <div className="min-h-screen bg-white px-6 py-6 pt-30 md:px-10">
      <div className="mx-auto max-w-6xl">
        <nav className="mb-4 flex items-center gap-1 text-xs text-gray-400">
          <Link href="/">Home</Link>
          <ChevronRight className="h-3 w-3" />
          <Link href={sourceInfo.href}>{sourceInfo.label}</Link>
          <ChevronRight className="h-3 w-3" />
          <span className="text-gray-500">{property.title || property.address}</span>
        </nav>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg bg-gray-100">
              {!adminMode && <SaveHomeButton propertyId={Number(property.id)} propertyName={property.title || property.address || "this home"} />}
              {galleryImages.length ? (
                <OptimizedImage
                  src={galleryImages[Math.min(activeImage, galleryImages.length - 1)]}
                  alt={property.title || property.address}
                  fill
                  sizes="(min-width: 1024px) 900px, 100vw"
                  quality={90}
                  loading="eager"
                  fetchPriority="high"
                  className="object-contain"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-400">
                  No image available
                </div>
              )}
            </div>

            {galleryImages.length > 1 && (
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {galleryImages.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    onClick={() => setActiveImage(index)}
                    className={`relative flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-md bg-gray-100 ring-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003251] ${
                      activeImage === index ? "ring-2 ring-[#003251]" : ""
                    }`}
                  >
                    <OptimizedImage
                      src={image}
                      alt={`${property.title || "Property"} view ${index + 1}`}
                      loading="lazy"
                      fill
                      sizes="(min-width: 640px) 220px, 50vw"
                      quality={90}
                      className="object-contain"
                    />
                  </button>
                ))}
              </div>
            )}

            <h1 className="mt-6 text-xl font-semibold text-[#003251]">
              {property.title || property.address}
            </h1>
            {property.title && property.address && (
              <p className="mt-1 text-sm text-gray-500">{property.address}</p>
            )}
            <p className="mt-2 text-2xl font-semibold text-gray-800">
              {displayPrice(property.price)}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-gray-600">
              <span className="flex items-center gap-1.5">
                <Maximize2 className="h-4 w-4" strokeWidth={2} />
                {displayBuildingSize(property.building_size)}
              </span>
              <span className="flex items-center gap-1.5">
                <BedDouble className="h-4 w-4" strokeWidth={2} />
                {property.units || "—"} units
              </span>
              {property.bathrooms && (
                <span className="flex items-center gap-1.5">
                  <Bath className="h-4 w-4" strokeWidth={2} />
                  {property.bathrooms}
                </span>
              )}
              <span className="text-gray-300">|</span>
              <span className="flex items-center gap-1.5">
                <Hammer className="h-4 w-4" strokeWidth={2} />
                Built in {property.year_built || "—"}
              </span>
            </div>

            <div className="mt-8">
              <h2 className="mb-3 text-lg font-semibold text-[#003251]">Description</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-gray-600">
                {showFullDescription ? description : descriptionPreview}
                {!showFullDescription && hasMoreDescription ? "..." : ""}
              </p>
              {hasMoreDescription && (
                <button
                  type="button"
                  onClick={() => setShowFullDescription((visible) => !visible)}
                  className="mt-2 text-sm font-medium text-[#003251] hover:underline"
                >
                  {showFullDescription ? "Read less" : "Read more ..."}
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-3">
              {property.agent_photo ? (
                <img
                  src={propertyUploadUrl(property.agent_photo)}
                  alt={property.agent_name || "Property agent"}
                  className="h-14 w-14 rounded-md object-contain"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-md bg-gray-100 text-lg font-semibold text-[#003251]">
                  {(property.agent_name || "K").charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-[#003251]">
                  {property.agent_name || "KeyNova Group"}
                </p>
                <p className="text-xs text-gray-500">{property.agent_title}</p>
                <p className="text-xs text-gray-500">{property.agent_phone}</p>
                {property.agent_email && (
                  <a
                    href={`mailto:${property.agent_email}`}
                    className="text-xs text-[#003251] hover:underline"
                  >
                    {property.agent_email}
                  </a>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowDocumentModal(true)}
              className="mt-4 block w-full bg-[#003251] py-2.5 text-center text-sm font-medium text-white hover:bg-[#0c2f4d]"
            >
              Read Document
            </button>

            <form onSubmit={handleSubmit} className="mt-8" noValidate>
              <h3 className="mb-4 text-base font-semibold text-[#003251]">Interested?</h3>

              <div className="grid grid-cols-2 gap-4">
                <ContactField error={errors.firstName} errorId="inquiry-first-name-error">
                  <input
                    required
                    type="text"
                    placeholder="First Name"
                    aria-label="First name"
                    autoComplete="given-name"
                    maxLength={100}
                    value={form.firstName}
                    onChange={(event) => updateField("firstName", event.target.value)}
                    onBlur={() => validateField("firstName")}
                    aria-invalid={Boolean(errors.firstName)}
                    aria-describedby="inquiry-first-name-error"
                    className={INQUIRY_FIELD_CLASS_NAME}
                  />
                </ContactField>
                <ContactField error={errors.lastName} errorId="inquiry-last-name-error">
                  <input
                    required
                    type="text"
                    placeholder="Last Name"
                    aria-label="Last name"
                    autoComplete="family-name"
                    maxLength={100}
                    value={form.lastName}
                    onChange={(event) => updateField("lastName", event.target.value)}
                    onBlur={() => validateField("lastName")}
                    aria-invalid={Boolean(errors.lastName)}
                    aria-describedby="inquiry-last-name-error"
                    className={INQUIRY_FIELD_CLASS_NAME}
                  />
                </ContactField>
              </div>

              <ContactField error={errors.email} errorId="inquiry-email-error" className="mt-5">
                <input
                  required
                  type="email"
                  placeholder="Email"
                  aria-label="Email"
                  autoComplete="email"
                  maxLength={254}
                  value={form.email}
                  onChange={(event) => updateField("email", event.target.value)}
                  onBlur={() => validateField("email")}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby="inquiry-email-error"
                  className={INQUIRY_FIELD_CLASS_NAME}
                />
              </ContactField>

              <ContactField error={errors.message} errorId="inquiry-message-error" className="mt-5">
                <textarea
                  required
                  maxLength={5000}
                  placeholder="Type your message here (at least 10 words) ..."
                  aria-label="Message"
                  value={form.message}
                  onChange={(event) => updateField("message", event.target.value)}
                  onBlur={() => validateField("message")}
                  aria-invalid={Boolean(errors.message)}
                  aria-describedby="inquiry-message-error"
                  rows={3}
                  className={`${INQUIRY_FIELD_CLASS_NAME} resize-none`}
                />
              </ContactField>

              <ContactField error={errors.phone} errorId="inquiry-phone-error" className="mt-5">
                <PhoneInput
                  required
                  aria-label="Phone"
                  autoComplete="tel"
                  value={form.phone}
                  onValueChange={(value) => updateField("phone", value)}
                  onBlur={() => validateField("phone")}
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby="inquiry-phone-error"
                  className={INQUIRY_FIELD_CLASS_NAME}
                />
              </ContactField>

              <label className="mt-5 flex items-start gap-2 text-xs text-gray-600">
                <input
                  required
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#003251]"
                />
                I agree to the terms &amp; conditions below
              </label>

              <p className="mt-3 text-[11px] leading-relaxed text-gray-500">
                I agree to be contacted by KeyNova Group via call, email, and text for real
                estate services. To opt out, you can reply &quot;Stop&quot; at any time or reply
                &quot;Help&quot; for assistance. Message and data rates may apply. Message frequency
                may vary. <Link href="/privacy-policy" className="text-[#003251] hover:underline">Privacy Policy</Link>
              </p>

              {formStatus && (
                <div
                  className={`mt-4 rounded-md border px-3 py-2.5 text-xs ${
                    formStatus.type === "success"
                      ? "border-green-200 bg-green-50 text-green-700"
                      : "border-red-200 bg-red-50 text-red-700"
                  }`}
                  role={formStatus.type === "error" ? "alert" : "status"}
                  aria-live="polite"
                >
                  <p className="font-semibold">
                    {formStatus.type === "success"
                      ? "Inquiry sent"
                      : "Inquiry not sent"}
                  </p>
                  <p className="mt-1">
                    {formStatus.type === "error" && "Reason: "}
                    {formStatus.message}
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={!agreed || formSubmitting}
                className="mt-5 w-full rounded-md border border-[#003251] py-2.5 text-sm font-medium text-[#003251] transition-colors hover:bg-[#003251] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#003251]"
              >
                {formSubmitting ? "Submitting..." : "Submit"}
              </button>
            </form>
          </div>
        </div>

        <div className="mt-14 w-full">
  <h2 className="mb-4 text-lg font-semibold text-[#003251]">Location</h2>

  <div className="relative w-full overflow-hidden border border-gray-200 bg-[#EAEDF0] aspect-12/19 sm:aspect-12/8 md:aspect-12/7 lg:aspect-12/6 lg:w-200">
    <iframe
      title={`Map of ${property.address || property.title}`}
      src={`https://www.google.com/maps?q=${encodedMapQuery}&z=14&output=embed`}
      className="absolute inset-0 h-full w-full border-0"
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
    />

    <div className="absolute left-3 top-3 flex w-[calc(100%-1.5rem)] max-w-[16rem] flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2 px-4 shadow-md">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[#003251]">
          {property.title || property.address}
        </p>

        <p className="truncate text-xs text-gray-500">
          {property.address}
        </p>
      </div>

      <div className="flex shrink-0 gap-2">
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodedMapQuery}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Open in Maps"
          className="rounded-full border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>

        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${encodedMapQuery}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Get directions"
          className="rounded-full bg-[#003251] p-1.5 text-white hover:bg-[#0c2f4d]"
        >
          <Navigation className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>

    {/* {property.lat !== null && property.lng !== null && (
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full">
        <MapPin
          className="h-8 w-8 fill-red-500 text-red-500 drop-shadow"
          strokeWidth={1.5}
        />
      </div>
    )} */}
  </div>
</div>

        <div className="mt-14">
          <h2 className="mb-5 text-lg font-semibold text-[#003251]">Facts &amp; features</h2>

          <div className="space-y-8">
            <FactsBlock heading="Property" facts={propertyFacts} />
            {showMoreFacts && <FactsBlock heading="Listing" facts={listingFacts} />}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFacts((visible) => !visible)}
            className="mt-5 flex items-center gap-1 text-sm font-medium text-[#003251] hover:underline"
          >
            {showMoreFacts ? (
              <>
                See less <ChevronUp className="h-4 w-4" />
              </>
            ) : (
              <>
                See more <ChevronDown className="h-4 w-4" />
              </>
            )}
          </button>
        </div>

        {similarListings.length > 0 && (
          <div className="mb-10 mt-14">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-[#003251]">Similar Listings</h2>
            </div>

            <div className="relative hidden sm:block">
              <button
                type="button"
                disabled={!canScrollPrevious}
                onClick={() =>
                  setCarouselStart((start) => Math.max(0, start - 1))
                }
                aria-label="Previous listings"
                className="absolute -left-4 top-1/3 z-10 flex -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white p-2 text-gray-500 shadow-md hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="grid grid-cols-3 gap-6">
                {visibleListings.map((listing) => {
                  const imageUrl = propertyUploadUrl(listing.cover_image);
                  return (
                    <Link
                      key={listing.id}
                      href={`/details?id=${listing.id}&source=related`}
                      className="group text-left"
                    >
                      <div className="relative aspect-7/5 overflow-hidden rounded-lg bg-gray-100">
                        {imageUrl ? (
                          <OptimizedImage
                            src={imageUrl}
                            alt={listing.title || listing.address}
                            fill
                            sizes="(min-width: 1024px) 400px, 100vw"
                            quality={90}
                            className="object-contain"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-sm text-gray-400">
                            No image available
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-600">
                        <span className="flex items-center gap-1">
                          <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
                          {displayBuildingSize(listing.building_size)}
                        </span>
                        <span className="text-gray-300">|</span>
                        <span className="flex items-center gap-1">
                          <BedDouble className="h-4 w-4" strokeWidth={2} />
                          {listing.units || "—"} units
                        </span>
                        {listing.year_built && (
                          <span className="flex items-center gap-1">
                            <Hammer className="h-4 w-4" strokeWidth={2} />
                            {listing.year_built}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-sm font-semibold text-[#003251]">
                        {listing.title}
                      </p>
                      <p className="text-sm text-gray-600">{listing.address}</p>
                      <p className="mt-1 text-base font-semibold text-gray-800">
                        {displayPrice(listing.price)}
                      </p>
                    </Link>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!canScrollNext}
                onClick={() =>
                  setCarouselStart((start) =>
                    Math.min(start + 1, Math.max(0, similarListings.length - 3)),
                  )
                }
                aria-label="Next listings"
                className="absolute -right-10 top-1/3 z-10 flex -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white p-2 text-gray-500 shadow-md hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="sm:hidden">
              <div className="grid grid-cols-1 gap-6">
                {mobileVisibleListings.map((listing) => {
                  const imageUrl = propertyUploadUrl(listing.cover_image);
                  return (
                    <Link
                      key={listing.id}
                      href={`/details?id=${listing.id}&source=related`}
                      className="group text-left"
                    >
                      <div className="relative aspect-7/5 overflow-hidden rounded-lg bg-gray-100">
                        {imageUrl ? (
                          <OptimizedImage
                            src={imageUrl}
                            alt={listing.title || listing.address}
                            fill
                            sizes="(min-width: 640px) 400px, 100vw"
                            quality={90}
                            className="object-contain"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-sm text-gray-400">
                            No image available
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-600">
                        <span className="flex items-center gap-1">
                          <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
                          {displayBuildingSize(listing.building_size)}
                        </span>
                        <span className="text-gray-300">|</span>
                        <span className="flex items-center gap-1">
                          <BedDouble className="h-4 w-4" strokeWidth={2} />
                          {listing.units || "—"} units
                        </span>
                        {listing.year_built && (
                          <span className="flex items-center gap-1">
                            <Hammer className="h-4 w-4" strokeWidth={2} />
                            {listing.year_built}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-sm font-semibold text-[#003251]">
                        {listing.title}
                      </p>
                      <p className="text-sm text-gray-600">{listing.address}</p>
                      <p className="mt-1 text-base font-semibold text-gray-800">
                        {displayPrice(listing.price)}
                      </p>
                    </Link>
                  );
                })}
              </div>

              {canLoadMoreListings && (
                <button
                  type="button"
                  onClick={() =>
                    setMobileVisibleCount((count) =>
                      Math.min(count + 3, similarListings.length),
                    )
                  }
                  className="mx-auto mt-6 block rounded-md border border-[#003251] px-5 py-2.5 text-sm font-medium text-[#003251] transition-colors hover:bg-[#003251] hover:text-white"
                >
                  Load more
                </button>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
    <DocumentAccessModal
      propertyId={property.id}
      propertyTitle={property.title || property.address}
      documents={property.documents}
      open={showDocumentModal}
      source={source || "listing"}
      verifiedVisitor={verifiedVisitor}
      onVerified={handleAccessVerified}
      onClose={() => setShowDocumentModal(false)}
    />
    </>
  );
}
