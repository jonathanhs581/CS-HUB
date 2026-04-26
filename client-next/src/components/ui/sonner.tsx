"use client"

import type { CSSProperties } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast border-border bg-popover text-popover-foreground shadow-lg",
          success:
            "border-l-4 border-l-emerald-500/70 [--normal-text:var(--popover-foreground)]",
          error:
            "border-l-4 border-l-destructive/80 [--normal-text:var(--popover-foreground)]",
          warning:
            "border-l-4 border-l-amber-500/75 [--normal-text:var(--popover-foreground)]",
          info:
            "border-l-4 border-l-ring/70 [--normal-text:var(--popover-foreground)]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
