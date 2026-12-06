import Navbar from "@/components/navbar/Navbar";
import FooterPage from "@/components/pages/Footerpage";
import PropertyDetailsPage from "@/components/pages/propertydetailspage/PropertyDetailspage";
import { getAdminSession } from "@/lib/auth/session";
import {
  fetchProperty,
  type PropertyRecord,
} from "@/lib/property-data";

interface DetailsPageProps {
  searchParams: Promise<{
    id?: string | string[];
    source?: string | string[];
  }>;
}

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DetailsPage({ searchParams }: DetailsPageProps) {
  const query = await searchParams;
  const propertyId = firstValue(query.id);
  const source = firstValue(query.source);
  const adminSession = await getAdminSession();
  let adminProperty: PropertyRecord | null = null;
  let adminPropertyError = "";

  if (adminSession && propertyId) {
    try {
      adminProperty = await fetchProperty(
        propertyId,
        adminSession.backendToken,
        undefined,
        source || "listing",
      );
      if (!adminProperty) adminPropertyError = "Property not found.";
    } catch (error) {
      adminPropertyError =
        error instanceof Error ? error.message : "Unable to load this property.";
    }
  }

  return (
    <div>
      <Navbar />
      <PropertyDetailsPage
        key={propertyId || "no-property"}
        propertyId={propertyId}
        source={source}
        adminMode={Boolean(adminSession)}
        initialAdminProperty={adminProperty}
        initialAdminError={adminPropertyError}
      />
      <FooterPage />
    </div>
  );
}
