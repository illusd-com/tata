"use client";
import { useEffect, useState } from "react";
import { Frame } from "@/components/frame";
import { LoginScreen } from "@/components/me-screens";
import { Onboarding, onboardingSeen } from "@/components/onboarding";

export default function Page() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!onboardingSeen()) setShow(true);
  }, []);
  return (
    <Frame nav={false}>
      <LoginScreen />
      {show ? <Onboarding onDone={() => setShow(false)} /> : null}
    </Frame>
  );
}
