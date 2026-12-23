"use client"

import { Moon, Sun, Monitor } from "lucide-react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import { useMenu } from "@/hooks/use-menu"

const options = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const { open, close, toggle, rootRef, menuRef, triggerRef, onMenuKeyDown, onRootBlur } = useMenu()

  return (
    <div className="relative" ref={rootRef} onBlur={onRootBlur}>
      <Button variant="ghost" size="icon" aria-label="Theme" ref={triggerRef} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Sun className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
        <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
      </Button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Theme"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 mt-2 w-36 space-y-1 rounded-md border bg-background p-2 shadow-lg"
        >
          {options.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              role="menuitemradio"
              aria-checked={theme === value}
              variant="ghost"
              size="sm"
              className={`w-full justify-start gap-2 ${theme === value ? "bg-accent" : ""}`}
              onClick={() => {
                setTheme(value)
                close(true)
              }}
            >
              <Icon size={16} aria-hidden />
              <span>{label}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
