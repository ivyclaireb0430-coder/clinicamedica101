"use client";

import { useId, useState } from "react";

type Option = { value: string; pricePhp: number };

/** Description + amount for a charge, with the clinic's price list as suggestions. Picking a service fills in its price. */
export function ServicePriceInputs({ options }: { options: Option[] }) {
  const listId = useId();
  const [amount, setAmount] = useState("");
  return (
    <>
      <input
        className="input col-span-2" name="description" required maxLength={120} list={listId}
        placeholder="Service (hal. Initial consultation). Walang diagnosis."
        onChange={(e) => {
          const hit = options.find((o) => o.value.toLowerCase() === e.target.value.trim().toLowerCase());
          if (hit) setAmount(String(hit.pricePhp));
        }}
      />
      <datalist id={listId}>
        {options.map((o) => <option key={o.value} value={o.value}>{`₱${o.pricePhp.toLocaleString("en-PH")}`}</option>)}
      </datalist>
      <input className="input" name="amountPhp" type="number" min={1} step={1} required placeholder="₱" value={amount} onChange={(e) => setAmount(e.target.value)} />
    </>
  );
}
