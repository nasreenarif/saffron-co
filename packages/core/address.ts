export const countries = [
  {
    code: "PK",
    name: "Pakistan",
    region: "Province / territory",
    postal: "Postal code",
    postalRequired: false,
    regionRequired: true,
    phone: "03001234567",
    regions: [
      "Punjab",
      "Sindh",
      "Khyber Pakhtunkhwa",
      "Balochistan",
      "Islamabad Capital Territory",
      "Azad Jammu and Kashmir",
      "Gilgit-Baltistan",
    ],
  },
  {
    code: "US",
    name: "United States",
    region: "State",
    postal: "ZIP code",
    postalRequired: true,
    regionRequired: true,
    phone: "+1 202 555 0123",
    regions: [],
  },
  {
    code: "GB",
    name: "United Kingdom",
    region: "County (optional)",
    postal: "Postcode",
    postalRequired: true,
    regionRequired: false,
    phone: "+44 7700 900123",
    regions: [],
  },
  {
    code: "CA",
    name: "Canada",
    region: "Province / territory",
    postal: "Postal code",
    postalRequired: true,
    regionRequired: true,
    phone: "+1 416 555 0123",
    regions: [],
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    region: "Emirate",
    postal: "",
    postalRequired: false,
    regionRequired: true,
    phone: "+971 50 123 4567",
    regions: [
      "Abu Dhabi",
      "Dubai",
      "Sharjah",
      "Ajman",
      "Umm Al Quwain",
      "Ras Al Khaimah",
      "Fujairah",
    ],
  },
] as const;
export function addressRules(code?: string) {
  return countries.find((c) => c.code === code);
}
export function canDeliver(code?: string) {
  return code === "PK";
}
