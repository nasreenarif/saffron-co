"use client";
import {
  countries,
  addressRules,
  canDeliver,
  type Customer,
} from "@saffron/core";
export function AddressFields({
  value,
  onChange,
}: {
  value: Customer;
  onChange: (value: Customer) => void;
}) {
  const rules = addressRules(value.country);
  const field = (
    key: keyof Customer,
    label: string,
    required = true,
    autoComplete?: string,
  ) => (
    <label>
      {label}
      <input
        required={required}
        value={value[key] || ""}
        maxLength={key === "address" ? 300 : 150}
        autoComplete={autoComplete}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <fieldset className="address-fields">
      <legend>Delivery address</legend>
      <label>
        Country
        <select
          required
          autoComplete="country"
          value={value.country || ""}
          onChange={(e) =>
            onChange({
              ...value,
              country: e.target.value,
              address: "",
              addressLine2: "",
              city: "",
              region: "",
              postalCode: "",
            })
          }
        >
          <option value="">Select your country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {rules && (
        <>
          {!canDeliver(rules.code) && (
            <p role="status" className="sample-callout">
              Delivery to {rules.name} is not available yet. You can save this
              address, but checkout currently serves Pakistan only.
            </p>
          )}
          {field("address", "Street address", true, "address-line1")}
          {field(
            "addressLine2",
            "Apartment, suite, building (optional)",
            false,
            "address-line2",
          )}
          <div className="form-grid">
            {field(
              "city",
              rules.code === "GB" ? "Town / city" : "City",
              true,
              "address-level2",
            )}
            <label>
              {rules.region}
              {rules.regions.length ? (
                <select
                  required={rules.regionRequired}
                  autoComplete="address-level1"
                  value={value.region || ""}
                  onChange={(e) =>
                    onChange({ ...value, region: e.target.value })
                  }
                >
                  <option value="">Select {rules.region.toLowerCase()}</option>
                  {rules.regions.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              ) : (
                <input
                  required={rules.regionRequired}
                  autoComplete="address-level1"
                  maxLength={80}
                  value={value.region || ""}
                  onChange={(e) =>
                    onChange({ ...value, region: e.target.value })
                  }
                />
              )}
            </label>
            {rules.postal &&
              field(
                "postalCode",
                rules.postal + (rules.postalRequired ? "" : " (optional)"),
                rules.postalRequired,
                "postal-code",
              )}
          </div>
        </>
      )}
    </fieldset>
  );
}
