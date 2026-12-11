"use client";
import { useState, type InputHTMLAttributes } from "react";
import clsx from "clsx";

export default function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={show ? "text" : "password"}
        className={clsx(
          "w-full rounded-lg border border-line bg-card py-2.5 pl-3 pr-16 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 aria-[invalid=true]:border-danger sm:text-sm",
          props.className,
        )}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-pressed={show}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 px-3 text-sm font-medium text-brand hover:underline"
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}
