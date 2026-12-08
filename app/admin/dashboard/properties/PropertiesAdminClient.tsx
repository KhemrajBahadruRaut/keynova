"use client";

import { Button, Checkbox, Space, Tag, Typography } from "antd";
import {
  AdminTable,
  AdminButton,
  AdminCard,
  AdminDialog,
  AdminForm,
  AdminInput,
  AdminNotice as ToastNotice,
  AdminSelect,
  AdminTextArea,
  AdminUploadInput,
  useAdminFeedback as useFeedback,
} from "@/app/admin/dashboard/_components/AdminUI";



import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import ImageCropModal from "@/components/ui/ImageCropModal";

import {
  hasValidationErrors,
  validateBuildingSize,
  validatePrice,
  validateText,
  validateUnits,
  validateYearBuilt,
} from "@/lib/validation";

interface Property {
  id: number;
  agent_id: number | null;
  title: string;
  address: string;
  price: string;
  building_size: string;
  units: string;
  year_built: string;
  description: string;
  highlights: string;
  agent_name: string;
  agent_title: string;
  agent_phone: string;
  agent_email: string;
  created_at: string;
  show_on_listing: boolean;
  show_off_market: boolean;
}

type PropertyForm = {
  agent_id: string;
  title: string;
  address: string;
  price: string;
  building_size: string;
  units: string;
  year_built: string;
  description: string;
  highlights: string;
};

interface AdminAgent {
  id: number;
  slug: string;
  name: string;
  role: string;
  photo: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
}

type PropertyFormField = keyof PropertyForm;

type PropertyMutationResponse = {
  status?: string;
  message?: string;
  id?: number | string;
};

const INITIAL_PROPERTY_FORM: PropertyForm = {
  agent_id: "",
  title: "",
  address: "",
  price: "",
  building_size: "",
  units: "",
  year_built: "",
  description: "",
  highlights: "",
};

const PROPERTY_FORM_FIELDS = Object.keys(
  INITIAL_PROPERTY_FORM,
) as PropertyFormField[];

const EMPTY_FILE_ERRORS = { images: "", documents: "" };
// Send small chunks so PHP upload limits do not cap the total original image size.
const IMAGE_CHUNK_SIZE = Math.floor(1.5 * 1024 * 1024);
const MAX_IMAGE_SIZE = 30 * 1024 * 1024;
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"];
const DOCUMENT_EXTENSIONS = ["pdf", "doc", "docx"];

function getPropertyFormErrors(form: PropertyForm) {
  return {
    agent_id: "",
    title: validateText(form.title, "Property title", {
      required: true,
      min: 3,
      max: 120,
    }),
    address: validateText(form.address, "Address", {
      required: true,
      min: 8,
      max: 250,
    }),
    price: validatePrice(form.price),
    building_size: validateBuildingSize(form.building_size),
    units: validateUnits(form.units),
    year_built: validateYearBuilt(form.year_built),
    description: validateText(form.description, "Description", { max: 5000 }),
    highlights: validateText(form.highlights, "Highlights", { max: 3000 }),
  };
}

function getFileExtension(file: File) {
  return file.name.split(".").pop()?.toLowerCase() || "";
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function splitHighlights(value: string) {
  const separator = /\r?\n/.test(value) ? /\r?\n/ : /,/;
  return value.split(separator).map((item) => item.trim()).filter(Boolean);
}

function validateImageFile(file: File) {
  if (!IMAGE_EXTENSIONS.includes(getFileExtension(file))) {
    return `"${file.name}" was rejected. Use a JPG, PNG, WebP, or GIF image.`;
  }
  if (file.size === 0) {
    return `"${file.name}" is empty. Choose an image that contains data.`;
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return `"${file.name}" is ${formatFileSize(file.size)}. Images must be 30 MB or smaller.`;
  }
  return "";
}

function validateDocumentFile(file: File) {
  if (!DOCUMENT_EXTENSIONS.includes(getFileExtension(file))) {
    return `"${file.name}" was rejected. Use a PDF, DOC, or DOCX document.`;
  }
  if (file.size > MAX_DOCUMENT_SIZE) {
    return `"${file.name}" is ${formatFileSize(file.size)}. Documents must be 10 MB or smaller.`;
  }
  return "";
}

function createPropertyFormData({
  form,
  showOnListing,
  showOffMarket,
  propertyId,
  lat,
  lng,
}: {
  form: PropertyForm;
  showOnListing: boolean;
  showOffMarket: boolean;
  propertyId?: number;
  lat: number | null;
  lng: number | null;
}) {
  const formData = new FormData();
  Object.entries(form).forEach(([key, value]) =>
    formData.append(key, value.trim()),
  );
  formData.append("show_on_listing", showOnListing ? "1" : "0");
  formData.append("show_off_market", showOffMarket ? "1" : "0");
  if (propertyId !== undefined) formData.append("id", String(propertyId));
  if (lat !== null) formData.append("lat", String(lat));
  if (lng !== null) formData.append("lng", String(lng));
  return formData;
}

async function readPropertyMutationResponse(response: Response) {
  const responseText = await response.text();
  let data: PropertyMutationResponse = {};

  try {
    data = JSON.parse(responseText) as PropertyMutationResponse;
  } catch {
    // An upstream server may return a plain-text payload-limit response.
  }

  if (response.status === 413) {
    return {
      status: "error",
      message:
        "The upload request exceeded a server size limit. Try again or contact support.",
    } satisfies PropertyMutationResponse;
  }

  if (!data.message && !response.ok) {
    data.message = `The server returned an error (${response.status}).`;
  }

  return data;
}

const API = process.env.NEXT_PUBLIC_API_BASE;
const ADMIN_API = "/api/admin";

export default function PropertiesAdminClient() {
  const router = useRouter();
  const { confirm } = useFeedback();
  const [properties, setProperties] = useState<Property[]>([]);
  const [agents, setAgents] = useState<AdminAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editProperty, setEditProperty] = useState<Property | null>(null);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [existingDocuments, setExistingDocuments] = useState<
    { name: string; file: string }[]
  >([]);

  // Form state
  const [form, setForm] = useState<PropertyForm>(INITIAL_PROPERTY_FORM);
  const [showOnListing, setShowOnListing] = useState(true);
  const [showOffMarket, setShowOffMarket] = useState(false);
  const [touchedFields, setTouchedFields] = useState<
    Partial<Record<PropertyFormField, boolean>>
  >({});

  // Geocoding state — resolved silently in the background
  const [geocodedLat, setGeocodedLat] = useState<number | null>(null);
  const [geocodedLng, setGeocodedLng] = useState<number | null>(null);
  const [geocodeStatus, setGeocodeStatus] = useState<
    "idle" | "loading" | "ok" | "fail"
  >("idle");

  const [images, setImages] = useState<File[]>([]);
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [documents, setDocuments] = useState<File[]>([]);
  const [fileErrors, setFileErrors] = useState(EMPTY_FILE_ERRORS);
  const [formLoading, setFormLoading] = useState(false);
  const [formMsg, setFormMsg] = useState({ type: "", text: "" });
  const isLoadingData = useRef(false);

  const formErrors = getPropertyFormErrors(form);
  const formHasErrors =
    hasValidationErrors(formErrors) ||
    hasValidationErrors(fileErrors) ||
    (!showOnListing && !showOffMarket);

  // ── Auto-geocode whenever address changes ─────────────────────────────────
  useEffect(() => {
    const address = form.address.trim();
    if (address.length < 8) {
      return;
    }

    const timer = setTimeout(async () => {
      setGeocodeStatus("loading");
      try {
        const url =
          "https://nominatim.openstreetmap.org/search?" +
          new URLSearchParams({
            q: address,
            format: "json",
            limit: "1",
            addressdetails: "0",
          });

        const res = await fetch(url, {
          headers: {
            "User-Agent": "PropertyListingsApp/1.0",
          },
        });
        const data = await res.json();

        if (data && data.length > 0) {
          setGeocodedLat(parseFloat(data[0].lat));
          setGeocodedLng(parseFloat(data[0].lon));
          setGeocodeStatus("ok");
        } else {
          setGeocodedLat(null);
          setGeocodedLng(null);
          setGeocodeStatus("fail");
        }
      } catch {
        setGeocodedLat(null);
        setGeocodedLng(null);
        setGeocodeStatus("fail");
      }
    }, 800); // debounce 800 ms

    return () => clearTimeout(timer);
  }, [form.address]);
  // ──────────────────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    if (isLoadingData.current) return;
    isLoadingData.current = true;

    try {
      const [propertyResponse, agentResponse] = await Promise.all([
        fetch(`${ADMIN_API}/property/get_properties.php?destination=all`, {
          cache: "no-store",
        }),
        fetch(`${ADMIN_API}/team/get_admin_members.php`, {
          cache: "no-store",
        }),
      ]);
      if (propertyResponse.status === 401 || agentResponse.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      const [propertyData, agentData] = await Promise.all([
        propertyResponse.json(),
        agentResponse.json(),
      ]);
      if (propertyData.status === "success") setProperties(propertyData.data || []);
      if (agentData.status === "success") setAgents(agentData.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      isLoadingData.current = false;
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden) void loadData();
    }, 60_000);
    return () => clearInterval(interval);
  }, [loadData]);

  const resetForm = () => {
    setForm(INITIAL_PROPERTY_FORM);
    setShowOnListing(true);
    setShowOffMarket(false);
    setTouchedFields({});
    setImages([]);
    setPendingImages([]);
    setDocuments([]);
    setFileErrors(EMPTY_FILE_ERRORS);
    setFormMsg({ type: "", text: "" });
    setExistingImages([]);
    setExistingDocuments([]);
    setGeocodedLat(null);
    setGeocodedLng(null);
    setGeocodeStatus("idle");
  };

  const updateFormField = (field: PropertyFormField, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setTouchedFields((current) => ({ ...current, [field]: true }));
    setFormMsg({ type: "", text: "" });
    if (field === "address" && value.trim().length < 8) {
      setGeocodedLat(null);
      setGeocodedLng(null);
      setGeocodeStatus("idle");
    } else if (field === "address") {
      setGeocodeStatus("loading");
    }
  };

  const markFieldTouched = (field: PropertyFormField) => {
    setTouchedFields((current) => ({ ...current, [field]: true }));
  };

  const fieldError = (field: PropertyFormField) =>
    touchedFields[field] ? formErrors[field] : "";

  const fieldClass = (field: PropertyFormField, resize = false) =>
    `w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${resize ? "resize-none " : ""
    }${fieldError(field)
      ? "border-slate-500 focus:ring-slate-200"
      : "border-slate-200 bg-slate-50 focus:border-[#003251] focus:bg-white focus:ring-[#003251]/25"
    }`;

  const openCreateForm = () => {
    setEditProperty(null);
    resetForm();
    setShowForm(true);
  };

  const openEditForm = async (p: Property) => {
    setEditProperty(p);
    resetForm();
    setForm({
      agent_id: p.agent_id ? String(p.agent_id) : "",
      title: p.title,
      address: p.address,
      price: p.price,
      building_size: p.building_size,
      units: p.units,
      year_built: p.year_built,
      description: p.description,
      highlights: splitHighlights(p.highlights).join("\n"),
    });
    setShowOnListing(p.show_on_listing);
    setShowOffMarket(p.show_off_market);

    try {
      const res = await fetch(
        `${ADMIN_API}/property/get_property.php?id=${p.id}`,
        { cache: "no-store" },
      );
      if (res.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      const d = await res.json();
      if (d.status === "success") {
        const item = Array.isArray(d.data) ? d.data[0] : d.data;
        setExistingImages(
          Array.isArray(item.images)
            ? item.images.filter((img: string) => img && img.trim() !== "")
            : []
        );
        setExistingDocuments(
          Array.isArray(item.documents) ? item.documents : []
        );
        setShowOnListing(Boolean(item.show_on_listing));
        setShowOffMarket(Boolean(item.show_off_market));
        // Pre-fill geocoords if already stored on the property
        if (item.lat && item.lng) {
          setGeocodedLat(parseFloat(item.lat));
          setGeocodedLng(parseFloat(item.lng));
          setGeocodeStatus("ok");
        }
      }
    } catch (err) {
      console.error("Failed to load existing images/documents", err);
    }

    setShowForm(true);
  };

  const submitPropertyForm = async (url: string, body: FormData) => {
    const response = await fetch(url, { method: "POST", body });
    if (response.status === 401) {
      router.replace("/admin");
      router.refresh();
      return null;
    }

    const data = await readPropertyMutationResponse(response);
    if (!response.ok || data.status !== "success") {
      throw new Error(data.message || "The property could not be saved.");
    }

    return data;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formHasErrors) {
      setTouchedFields(
        Object.fromEntries(
          PROPERTY_FORM_FIELDS.map((field) => [field, true]),
        ) as Record<PropertyFormField, boolean>,
      );
      setFormMsg({
        type: "error",
        text: "Please correct the highlighted fields before saving.",
      });
      return;
    }

    setFormLoading(true);
    setFormMsg({ type: "", text: "" });

    const initialUrl = editProperty
      ? `${ADMIN_API}/property/update_property.php`
      : `${ADMIN_API}/property/create_property.php`;
    let propertyId = editProperty?.id;
    let propertySaved = false;

    try {
      const initialResult = await submitPropertyForm(
        initialUrl,
        createPropertyFormData({
          form,
          showOnListing,
          showOffMarket,
          propertyId,
          lat: geocodedLat,
          lng: geocodedLng,
        }),
      );
      if (!initialResult) return;
      propertySaved = true;

      if (propertyId === undefined) {
        propertyId = Number(initialResult.id);
        if (!Number.isSafeInteger(propertyId) || propertyId <= 0) {
          throw new Error("The backend did not return the new property ID.");
        }
      }

      for (const image of images) {
        const uploadId = crypto.randomUUID();
        const chunkCount = Math.ceil(image.size / IMAGE_CHUNK_SIZE);

        try {
          for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
            const start = chunkIndex * IMAGE_CHUNK_SIZE;
            const chunk = image.slice(
              start,
              Math.min(start + IMAGE_CHUNK_SIZE, image.size),
            );
            const chunkFormData = new FormData();
            chunkFormData.append("property_id", String(propertyId));
            chunkFormData.append("upload_id", uploadId);
            chunkFormData.append("original_name", image.name);
            chunkFormData.append("total_size", String(image.size));
            chunkFormData.append("chunk_index", String(chunkIndex));
            chunkFormData.append("chunk_count", String(chunkCount));
            chunkFormData.append(
              "chunk",
              chunk,
              `${image.name}.part${chunkIndex}`,
            );

            const chunkResult = await submitPropertyForm(
              `${ADMIN_API}/property/upload_property_image_chunk.php`,
              chunkFormData,
            );
            if (!chunkResult) return;
          }
        } catch (error) {
          const reason =
            error instanceof Error ? error.message : "Please try again.";
          throw new Error(
            `"${image.name}" could not be uploaded. ${reason}`,
          );
        }

        setImages((current) =>
          current.filter((file) => file !== image),
        );
      }

      for (const document of documents) {
        const uploadId = crypto.randomUUID();
        const chunkCount = Math.ceil(document.size / IMAGE_CHUNK_SIZE);

        try {
          for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
            const start = chunkIndex * IMAGE_CHUNK_SIZE;
            const chunk = document.slice(
              start,
              Math.min(start + IMAGE_CHUNK_SIZE, document.size),
            );
            const chunkFormData = new FormData();
            chunkFormData.append("property_id", String(propertyId));
            chunkFormData.append("upload_id", uploadId);
            chunkFormData.append("original_name", document.name);
            chunkFormData.append("total_size", String(document.size));
            chunkFormData.append("chunk_index", String(chunkIndex));
            chunkFormData.append("chunk_count", String(chunkCount));
            chunkFormData.append(
              "chunk",
              chunk,
              `${document.name}.part${chunkIndex}`,
            );

            const chunkResult = await submitPropertyForm(
              `${ADMIN_API}/property/upload_property_document_chunk.php`,
              chunkFormData,
            );
            if (!chunkResult) return;
          }
        } catch (error) {
          const reason =
            error instanceof Error ? error.message : "Please try again.";
          throw new Error(
            `"${document.name}" could not be uploaded. ${reason}`,
          );
        }

        setDocuments((current) =>
          current.filter((file) => file !== document),
        );
      }

      setFormMsg({
        type: "success",
        text: editProperty ? "Property updated!" : "Property created!",
      });
      void loadData();
      setTimeout(() => {
        setShowForm(false);
      }, 1500);
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Please try again.";

      if (propertySaved && propertyId !== undefined && !editProperty) {
        setEditProperty({
          id: propertyId,
          ...form,
          agent_id: form.agent_id ? Number(form.agent_id) : null,
          agent_name: agents.find((agent) => String(agent.id) === form.agent_id)?.name || "",
          agent_title: agents.find((agent) => String(agent.id) === form.agent_id)?.role || "",
          agent_phone: agents.find((agent) => String(agent.id) === form.agent_id)?.phone || "",
          agent_email: agents.find((agent) => String(agent.id) === form.agent_id)?.email || "",
          created_at: new Date().toISOString(),
          show_on_listing: showOnListing,
          show_off_market: showOffMarket,
        });
      }

      if (propertySaved) void loadData();
      setFormMsg({
        type: "error",
        text: propertySaved
          ? `The property was saved, but ${reason} Press Save Property to retry the remaining file(s).`
          : reason,
      });
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    const confirmed = await confirm({
      title: "Delete property?",
      message: "This property and its associated content will be permanently removed.",
      confirmLabel: "Delete property",
      tone: "danger",
    });
    if (!confirmed) return;
    const response = await fetch(`${ADMIN_API}/property/delete_property.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (response.status === 401) {
      router.replace("/admin");
      router.refresh();
      return;
    }
    loadData();
  };

  const handleDeleteExistingImage = async (filename: string) => {
    const confirmed = await confirm({
      title: "Remove image?",
      message: "This image will be removed from the property.",
      confirmLabel: "Remove image",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      const response = await fetch(`${ADMIN_API}/property/delete_property_image.php`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ property_id: editProperty?.id, filename }),
      });
      if (response.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.status !== "success") {
        throw new Error(result.message || "The image could not be removed.");
      }
      setExistingImages((prev) => prev.filter((img) => img !== filename));
    } catch (err) {
      console.error("Failed to delete image", err);
      setFormMsg({
        type: "error",
        text: err instanceof Error ? err.message : "The image could not be removed.",
      });
    }
  };

  const handleDeleteExistingDocument = async (filename: string) => {
    const confirmed = await confirm({
      title: "Remove document?",
      message: "This document will be removed from the property.",
      confirmLabel: "Remove document",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      const response = await fetch(`${ADMIN_API}/property/delete_property_document.php`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ property_id: editProperty?.id, filename }),
      });
      if (response.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      setExistingDocuments((prev) =>
        prev.filter((doc) => doc.file !== filename)
      );
    } catch (err) {
      console.error("Failed to delete document", err);
    }
  };

  const handleAddImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newFiles = Array.from(e.target.files || []);
    const nextImages = [...images, ...pendingImages, ...newFiles];
    const validationError = newFiles.map(validateImageFile).find(Boolean) || "";

    if (nextImages.length > 20) {
      setFileErrors((current) => ({
        ...current,
        images: `Files were rejected. You selected ${nextImages.length} images; the maximum is 20.`,
      }));
    } else if (validationError) {
      setFileErrors((current) => ({
        ...current,
        images: validationError,
      }));
    } else {
      setPendingImages((current) => [...current, ...newFiles]);
      setFileErrors((current) => ({ ...current, images: "" }));
    }
    e.target.value = "";
  };

  const handleDocuments = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextDocuments = Array.from(e.target.files || []);
    const validationError =
      nextDocuments.map(validateDocumentFile).find(Boolean) || "";

    if (validationError) {
      setDocuments([]);
      setFileErrors((current) => ({
        ...current,
        documents: validationError,
      }));
      e.target.value = "";
      return;
    }

    setDocuments(nextDocuments);
    setFileErrors((current) => ({
      ...current,
      documents: "",
    }));
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    setFileErrors((current) => ({ ...current, images: "" }));
  };

  const completePropertyImageCrop = (file: File) => {
    setImages((current) => [...current, file]);
    setPendingImages((current) => current.slice(1));
  };

  // Geocode status badge shown below the address field
  const geocodeBadge = () => {
    if (form.address.trim().length < 8) return null;
    if (geocodeStatus === "loading")
      return (
        <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
          <span className="inline-block w-3 h-3 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
          Locating address…
        </p>
      );
    if (geocodeStatus === "ok")
      return (
        <p className="text-xs text-slate-600 mt-1">
          ✓ Location found — pin will appear on map
        </p>
      );
    if (geocodeStatus === "fail")
      return (
        <p className="mt-1 text-xs text-slate-500">
          ⚠ Address not found on map — property will still be saved
        </p>
      );
    return null;
  };

  return (
    <>
      <ToastNotice
        message={formMsg.text}
        kind={formMsg.type === "success" ? "success" : "error"}
      />


      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#003251]">
          Administration
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[#003251] sm:text-3xl">
          Properties
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Create, update, publish, and manage KeyNova property listings.
        </p>
      </div>

      <AdminCard className="overflow-hidden rounded-xl border border-[#d1d5db] bg-white shadow-sm shadow-[#003251]/5">
        <div className="p-4 sm:p-6">
          <div>
            <div className="flex justify-between items-center mb-5">
              <h2 className="text-lg font-semibold text-gray-900">
                All Properties
              </h2>
              <AdminButton
                onClick={openCreateForm}
                className="flex items-center gap-2 rounded-lg bg-[#003251] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#003251]"
              >
                <Plus className="h-4 w-4" /> Add Property
              </AdminButton>
            </div>

            <AdminTable<Property>
              dataSource={properties}
              loading={loading}
              locale={{ emptyText: "No properties yet. Add your first listing." }}
              columns={[
                { title: "Property", key: "property", width: 300, render: (_, property) => <div><Typography.Text strong>{property.title}</Typography.Text><p className="mt-1 text-sm text-slate-500">{property.address}</p></div> },
                { title: "Price", dataIndex: "price", key: "price", width: 150 },
                { title: "Details", key: "details", width: 200, render: (_, property) => <div>{property.building_size || "—"}<p className="text-xs text-slate-500">{property.units || "—"} units</p></div> },
                { title: "Published to", key: "destination", width: 200, render: (_, property) => <Space wrap>{property.show_on_listing && <Tag color="#003251">Listings</Tag>}{property.show_off_market && <Tag color="#003251">Exclusive</Tag>}{!property.show_on_listing && !property.show_off_market && <Tag>Hidden</Tag>}</Space> },
                {
                  title: "Actions", key: "actions", width: 220, render: (_, property) => <Space wrap>
                    <Button href={`/details?id=${property.id}&source=${property.show_off_market && !property.show_on_listing ? "exclusive" : "listing"}`} target="_blank" rel="noreferrer">View</Button>
                    <Button onClick={() => openEditForm(property)}>Edit</Button>
                    <Button danger onClick={() => handleDelete(property.id)}>Delete</Button>
                  </Space>
                },
              ]}
            />
          </div>
        </div>
      </AdminCard>

      {/* Property Form Modal */}
      {showForm && (
        <AdminDialog title={editProperty ? "Edit Property" : "Add New Property"} onClose={() => setShowForm(false)} busy={formLoading} width={900} >
          <AdminForm
            onSubmit={handleSubmit}
            className="space-y-5"
            noValidate
          >
            <fieldset>
              <legend className="text-sm font-semibold uppercase tracking-wide text-[#003251]">
                Publish To *
              </legend>
              <p className="mt-1 text-xs text-gray-500">
                Select one page or both pages for this property.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Checkbox
                  name="show_on_listing"
                  checked={showOnListing}
                  onChange={(event) => {
                    setShowOnListing(event.target.checked);
                    setFormMsg({ type: "", text: "" });
                  }}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${showOnListing
                    ? "border-[#003251] bg-[#f3f4f6]"
                    : "border-gray-200 hover:border-gray-300"
                    }`}
                >
                  <span>
                    <span className="block text-sm font-medium text-gray-900">
                      Property Listing
                    </span>
                    <span className="block text-xs text-gray-500">
                      Show on the main listings page.
                    </span>
                  </span>
                </Checkbox>
                <Checkbox
                  name="show_off_market"
                  checked={showOffMarket}
                  onChange={(event) => {
                    setShowOffMarket(event.target.checked);
                    setFormMsg({ type: "", text: "" });
                  }}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${showOffMarket
                    ? "border-[#003251] bg-[#f3f4f6]"
                    : "border-gray-200 hover:border-gray-300"
                    }`}
                >
                  <span>
                    <span className="block text-sm font-medium text-gray-900">
                      Exclusive
                    </span>
                    <span className="block text-xs text-gray-500">
                      Show on the Exclusive page.
                    </span>
                  </span>
                </Checkbox>
              </div>
              {!showOnListing && !showOffMarket && (
                <p className="mt-2 text-xs text-slate-600" role="alert">
                  Select at least one page.
                </p>
              )}
            </fieldset>

            {/* Property Info */}
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-3 uppercase tracking-wide">
                Property Info
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <label htmlFor="property-title" className="block text-xs font-medium text-gray-600 mb-1">
                    Property Title *
                  </label>
                  <AdminInput
                    id="property-title"
                    name="title"
                    required
                    minLength={3}
                    maxLength={120}
                    className={fieldClass("title")}
                    value={form.title}
                    onChange={(e) => updateFormField("title", e.target.value)}
                    onBlur={() => markFieldTouched("title")}
                    aria-invalid={Boolean(fieldError("title"))}
                    aria-describedby="property-title-error"
                    placeholder="South End Plaza"
                  />
                  <p
                    id="property-title-error"
                    className="mt-1 min-h-4 text-xs text-slate-600"
                    aria-live="polite"
                  >
                    {fieldError("title")}
                  </p>
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="property-address" className="block text-xs font-medium text-gray-600 mb-1">
                    Address *
                  </label>
                  <AdminInput
                    id="property-address"
                    name="address"
                    required
                    minLength={8}
                    maxLength={250}
                    autoComplete="street-address"
                    className={fieldClass("address")}
                    value={form.address}
                    onChange={(e) =>
                      updateFormField("address", e.target.value)
                    }
                    onBlur={() => markFieldTouched("address")}
                    aria-invalid={Boolean(fieldError("address"))}
                    aria-describedby="property-address-error property-geocode-status"
                    placeholder="310 S Main St, Thomaston, CT 06787"
                  />

                  <p
                    id="property-address-error"
                    className="mt-1 min-h-4 text-xs text-slate-600"
                    aria-live="polite"
                  >
                    {fieldError("address")}
                  </p>

                  {/* Geocode status badge */}
                  <div id="property-geocode-status" aria-live="polite">
                    {geocodeBadge()}
                  </div>

                  {/* Map preview — only shown once geocode succeeds */}
                  {geocodeStatus === "ok" &&
                    geocodedLat &&
                    geocodedLng && (
                      <div className="mt-2 rounded-lg overflow-hidden h-40 border border-gray-200">
                        <iframe
                          title="Address preview"
                          width="100%"
                          height="100%"
                          style={{ border: 0 }}
                          loading="lazy"
                          src={`https://www.google.com/maps?q=${geocodedLat},${geocodedLng}&z=14&output=embed`}
                        />
                      </div>
                    )}
                </div>

                <div>
                  <label htmlFor="property-price" className="block text-xs font-medium text-gray-600 mb-1">
                    Sale Price *
                  </label>
                  <AdminInput
                    id="property-price"
                    name="price"
                    required
                    inputMode="decimal"
                    maxLength={24}
                    pattern="\$?[\d,]+(\.\d{1,2})?"
                    className={fieldClass("price")}
                    value={form.price}
                    onChange={(e) => updateFormField("price", e.target.value)}
                    onBlur={() => markFieldTouched("price")}
                    aria-invalid={Boolean(fieldError("price"))}
                    aria-describedby="property-price-error"
                    placeholder="$2,450,000"
                  />
                  <p
                    id="property-price-error"
                    className="mt-1 min-h-4 text-xs text-slate-600"
                    aria-live="polite"
                  >
                    {fieldError("price")}
                  </p>
                </div>
                <div>
                  <label htmlFor="property-building-size" className="block text-xs font-medium text-gray-600 mb-1">
                    Building Size
                  </label>
                  <AdminInput
                    id="property-building-size"
                    name="building_size"
                    inputMode="decimal"
                    maxLength={24}
                    className={fieldClass("building_size")}
                    value={form.building_size}
                    onChange={(e) =>
                      updateFormField("building_size", e.target.value)
                    }
                    onBlur={() => markFieldTouched("building_size")}
                    aria-invalid={Boolean(fieldError("building_size"))}
                    aria-describedby="property-building-size-error"
                    placeholder="14,614 SF"
                  />
                  <p
                    id="property-building-size-error"
                    className="mt-1 min-h-4 text-xs text-slate-600"
                    aria-live="polite"
                  >
                    {fieldError("building_size")}
                  </p>
                </div>
                <div>
                  <label htmlFor="property-units" className="block text-xs font-medium text-gray-600 mb-1">
                    Units
                  </label>
                  <AdminInput
                    id="property-units"
                    name="units"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    className={fieldClass("units")}
                    value={form.units}
                    onChange={(e) => updateFormField("units", e.target.value)}
                    onBlur={() => markFieldTouched("units")}
                    aria-invalid={Boolean(fieldError("units"))}
                    aria-describedby="property-units-error"
                    placeholder="17"
                  />
                  <p
                    id="property-units-error"
                    className="mt-1 min-h-4 text-xs text-slate-600"
                    aria-live="polite"
                  >
                    {fieldError("units")}
                  </p>
                </div>
                <div>
                  <label htmlFor="property-year-built" className="block text-xs font-medium text-gray-600 mb-1">
                    Year Built
                  </label>
                  <AdminInput
                    id="property-year-built"
                    name="year_built"
                    inputMode="numeric"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    className={fieldClass("year_built")}
                    value={form.year_built}
                    onChange={(e) =>
                      updateFormField("year_built", e.target.value)
                    }
                    onBlur={() => markFieldTouched("year_built")}
                    aria-invalid={Boolean(fieldError("year_built"))}
                    aria-describedby="property-year-built-error"
                    placeholder="1971"
                  />
                  <p
                    id="property-year-built-error"
                    className="mt-1 min-h-4 text-xs text-slate-600"
                    aria-live="polite"
                  >
                    {fieldError("year_built")}
                  </p>
                </div>
              </div>
            </div>

            {/* Description & Highlights */}
            <div>
              <label htmlFor="property-description" className="block text-xs font-medium text-gray-600 mb-1">
                Property Description
              </label>
              <AdminTextArea
                id="property-description"
                name="description"
                rows={4}
                maxLength={5000}
                className={fieldClass("description", true)}
                value={form.description}
                onChange={(e) =>
                  updateFormField("description", e.target.value)
                }
                onBlur={() => markFieldTouched("description")}
                aria-invalid={Boolean(fieldError("description"))}
                aria-describedby="property-description-error"
                placeholder="Describe the property…"
              />
              <p
                id="property-description-error"
                className="mt-1 min-h-4 text-xs text-slate-600"
                aria-live="polite"
              >
                {fieldError("description")}
              </p>
            </div>
            <div>
              <label htmlFor="property-highlights" className="block text-xs font-medium text-gray-600 mb-1">
                Highlights
              </label>
              <p className="mb-2 text-xs text-gray-500">Add each property highlight as its own item.</p>
              <div className="space-y-2">
                {(form.highlights ? form.highlights.split(/\r?\n/) : [""]).map((highlight, index, items) => (
                  <div key={index} className="flex items-center gap-2">
                    <span className="text-sm text-slate-400" aria-hidden="true">•</span>
                    <AdminInput
                      id={index === 0 ? "property-highlights" : `property-highlight-${index}`}
                      value={highlight}
                      maxLength={3000}
                      className={fieldClass("highlights")}
                      onChange={(event) => {
                        const next = [...items];
                        next[index] = event.target.value;
                        updateFormField("highlights", next.join("\n"));
                      }}
                      onBlur={() => markFieldTouched("highlights")}
                      aria-invalid={Boolean(fieldError("highlights"))}
                      aria-describedby="property-highlights-error"
                      placeholder="For example, renovated kitchens"
                    />
                    <AdminButton
                      type="button"
                      onClick={() => updateFormField("highlights", items.filter((_, itemIndex) => itemIndex !== index).join("\n"))}
                      aria-label={`Remove highlight ${index + 1}`}
                      className="shrink-0 px-3 py-2 text-sm text-slate-500 hover:text-rose-700"
                    >
                      Remove
                    </AdminButton>
                  </div>
                ))}
              </div>
              <AdminButton
                type="button"
                onClick={() => updateFormField("highlights", [...(form.highlights ? form.highlights.split(/\r?\n/) : []), ""].join("\n"))}
                className="mt-2 text-sm font-medium text-[#003251]"
              >
                + Add highlight
              </AdminButton>
              <p
                id="property-highlights-error"
                className="mt-1 min-h-4 text-xs text-slate-600"
                aria-live="polite"
              >
                {fieldError("highlights")}
              </p>
            </div>

            {/* Agent relationship */}
            <div>
              <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-700">
                Listing Agent
              </h4>
              <label htmlFor="property-agent" className="mb-1 block text-xs font-medium text-gray-600">
                Assign an existing team member
              </label>
              <AdminSelect
                id="property-agent"
                name="agent_id"
                value={form.agent_id}
                onChange={(event) => updateFormField("agent_id", event.target.value)}
                className={fieldClass("agent_id")}
              >
                <option value="">No agent assigned</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} — {agent.role}{agent.is_active ? "" : " (hidden)"}
                  </option>
                ))}
              </AdminSelect>
              <p className="mt-2 text-xs leading-5 text-gray-500">
                Agent contact details, photo, and profile URL come from the Team section, so they only need to be maintained once.
              </p>
              {form.agent_id && (() => {
                const selectedAgent = agents.find((agent) => String(agent.id) === form.agent_id);
                return selectedAgent ? (
                  <div className="mt-3 rounded-xl border border-[#d1d5db] bg-[#f3f4f6] px-4 py-3">
                    <p className="text-sm font-semibold text-[#003251]">{selectedAgent.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{selectedAgent.role}</p>
                    <p className="mt-2 text-xs text-[#003251]">/{selectedAgent.slug}</p>
                  </div>
                ) : null;
              })()}
            </div>

            {/* Files */}
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-3 uppercase tracking-wide">
                Files
              </h4>
              <div className="space-y-3">
                <div>
                  <label htmlFor="property-images" className="block text-xs font-medium text-gray-600 mb-1">
                    Property Images
                  </label>
                  <p id="property-images-help" className="mb-2 text-xs text-gray-500">
                    JPG, PNG, WebP, or GIF. Maximum 20 images and 30 MB per image. Each new image can be cropped to the same 4:3 card size.
                  </p>
                  {editProperty && existingImages.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-3">
                      {existingImages.map((img, index) => (
                        <div
                          key={img}
                          className="relative h-24 w-24 overflow-hidden rounded-lg border border-gray-200"
                        >
                          <img
                            src={`${API}/uploads/${img}`}
                            alt={`Property image ${index + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteExistingImage(img)}
                            aria-label={`Remove property image ${index + 1}`}
                            title="Remove image"
                            className="absolute inset-x-0 bottom-0 flex h-7 items-center justify-center bg-rose-700/95 text-xs font-semibold text-white transition-colors hover:bg-rose-800 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-[#003251]"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <AdminUploadInput
                    id="property-images"
                    name="images"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.gif"
                    multiple
                    className="w-full text-sm text-gray-500 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-[#003251] hover:file:bg-slate-100"
                    onChange={handleAddImages}
                    onClick={() =>
                      setFileErrors((current) => ({
                        ...current,
                        images: "",
                      }))
                    }
                    aria-invalid={Boolean(fileErrors.images)}
                    aria-describedby="property-images-help property-images-error"
                  />
                  <p id="property-images-error" className="mt-1 min-h-4 text-xs text-slate-600" aria-live="polite">
                    {fileErrors.images}
                  </p>
                  {images.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {images.map((file, i) => (
                        <div
                          key={i}
                          className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200"
                        >
                          <img
                            src={URL.createObjectURL(file)}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1 py-0.5 text-center text-[9px] text-white">
                            {formatFileSize(file.size)}
                          </span>
                          <AdminButton
                            type="button"
                            onClick={() => removeImage(i)}
                            className="absolute top-0 right-0 bg-black/60 text-white text-xs w-4 h-4 flex items-center justify-center rounded-bl-md"
                          >
                            ✕
                          </AdminButton>
                        </div>
                      ))}
                      <p className="w-full text-xs text-gray-400 mt-1">
                        {images.length} new image(s), {formatFileSize(
                          images.reduce((total, file) => total + file.size, 0),
                        )} total
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="property-documents" className="block text-xs font-medium text-gray-600 mb-1">
                    Secure Documents
                  </label>
                  <p id="property-documents-help" className="mb-2 text-xs text-gray-500">
                    PDF, DOC, or DOCX. Maximum file size: 10 MB per document.
                  </p>
                  {editProperty && existingDocuments.length > 0 && (
                    <ul className="space-y-1 mb-3">
                      {existingDocuments.map((doc) => (
                        <li
                          key={doc.file}
                          className="flex justify-between items-center text-sm bg-gray-50 px-3 py-2 rounded-lg"
                        >
                          <span className="text-gray-700 truncate">
                            📄 {doc.name}
                          </span>
                          <AdminButton
                            type="button"
                            danger
                            onClick={() =>
                              handleDeleteExistingDocument(doc.file)
                            }
                            className="text-slate-500 hover:text-slate-700 text-xs font-medium"
                          >
                            Remove
                          </AdminButton>
                        </li>
                      ))}
                    </ul>
                  )}
                  <AdminUploadInput
                    id="property-documents"
                    name="documents"
                    type="file"
                    accept=".pdf,.doc,.docx"
                    multiple
                    className="w-full text-sm text-gray-500 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-[#003251] hover:file:bg-slate-100"
                    onChange={handleDocuments}
                    onClick={() =>
                      setFileErrors((current) => ({
                        ...current,
                        documents: "",
                      }))
                    }
                    aria-invalid={Boolean(fileErrors.documents)}
                    aria-describedby="property-documents-help property-documents-error"
                  />
                  <p id="property-documents-error" className="mt-1 min-h-4 text-xs text-slate-600" aria-live="polite">
                    {fileErrors.documents}
                  </p>
                  {documents.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-gray-600">
                      {documents.map((file) => (
                        <li
                          key={`${file.name}-${file.lastModified}`}
                          className="flex items-center justify-between gap-3 rounded-md bg-gray-50 px-2 py-1.5"
                        >
                          <span className="min-w-0 truncate">{file.name}</span>
                          <span className="shrink-0 text-gray-400">
                            {formatFileSize(file.size)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <AdminButton
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 rounded-lg border border-slate-200 py-2.5 text-sm text-slate-700 transition-colors hover:bg-slate-50"
              >
                Cancel
              </AdminButton>
              <AdminButton
                type="submit"
                disabled={formLoading || formHasErrors}
                className="flex-1 rounded-lg bg-[#003251] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#003251] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {formLoading
                  ? "Saving…"
                  : editProperty
                    ? "Update Property"
                    : "Create Property"}
              </AdminButton>
            </div>
          </AdminForm>
        </AdminDialog>
      )}
      {showForm && pendingImages[0] && (
        <ImageCropModal
          zIndex={1200}
          file={pendingImages[0]}
          aspect={4 / 3}
          freeCrop
          freeCropAspect={4 / 3}
          allowFitWholeImage
          showCardPreview
          outputWidth={1600}
          outputFormat="image/webp"
          outputQuality={0.88}
          title={`Crop property image (${images.length + 1} of ${images.length + pendingImages.length})`}
          onComplete={completePropertyImageCrop}
          onCancel={() => setPendingImages((current) => current.slice(1))}
        />
      )}
    </>
  );
}
