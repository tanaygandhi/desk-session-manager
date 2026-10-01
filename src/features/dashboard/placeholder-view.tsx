import { Construction } from "lucide-react";
import { motion } from "framer-motion";

export function PlaceholderView({ title }: { title: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-24 text-center"
    >
      <div className="mb-4 rounded-2xl bg-muted/50 p-5">
        <Construction className="h-10 w-10 text-muted-foreground/50" />
      </div>
      <h2 className="mb-2 text-xl font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        This module is coming soon. We're building it right now.
      </p>
    </motion.div>
  );
}
