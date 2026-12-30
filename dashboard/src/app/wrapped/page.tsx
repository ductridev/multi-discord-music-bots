import { Suspense } from "react";
import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { Wrapped } from "./Wrapped";

const text = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "700", "800"],
  variable: "--font-text",
});
const title = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: "900",
  style: "italic",
  variable: "--font-title",
});

export const metadata: Metadata = {
  title: "BuNgo Wrapped",
  description: "Một năm âm nhạc của bạn cùng BuNgo",
};

export default function WrappedPage() {
  return (
    <div className={`${text.variable} ${title.variable}`}>
      <Suspense>
        <Wrapped />
      </Suspense>
    </div>
  );
}
