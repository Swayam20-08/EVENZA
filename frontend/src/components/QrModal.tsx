import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Spinner } from "./ui";

export function QrCodeImage({ payload, size = 180 }: { payload: string; size?: number }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(payload, {
      width: size * 2,
      margin: 1,
      color: { dark: "#080808", light: "#FFFFFF" },
    }).then((url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [payload, size]);

  if (!src) {
    return (
      <div
        className="flex items-center justify-center rounded-xl bg-[#242424]"
        style={{ width: size, height: size }}
      >
        <Spinner label="Generating QR code" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="Signed ticket QR code"
      width={size}
      height={size}
      className="rounded-xl bg-white p-2"
    />
  );
}
