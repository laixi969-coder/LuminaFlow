"use client";
import { useEffect, useState } from "react";
import { activity } from "@/lib/operations/activity";

export function PosterProof() {
  const [changed, setChanged] = useState(false);
  useEffect(() => activity("visit", "about"), []);
  return (
    <figure className="lf-public-proof">
      <div>
        <div className="lf-print">
          <div className="lf-print-cap">
            春茶限定 <em>Spring Collection</em>
          </div>
          <div className="lf-print-type">
            <b>春山乌龙</b>
            <span aria-live="polite">¥{changed ? 25 : 28}</span>
          </div>
          <p>竹影入盏，春意初回。</p>
          <img src="/images/studio/tea-gift.webp" fetchPriority="high" alt="竹影中的春茶礼盒与青瓷杯" />
          <div className="lf-print-cap">
            春季茶礼 <em>Oolong Tea</em>
          </div>
        </div>
      </div>
      <figcaption>
        <span>价签演示　{changed ? "V02" : "V01"}</span>
        <button onClick={() => setChanged(!changed)}>{changed ? "恢复 ¥28" : "试改成 ¥25"}</button>
      </figcaption>
    </figure>
  );
}
