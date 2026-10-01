import { motion } from "framer-motion";

import { LazyScreen } from "@/lib/lazy-screen";

const pageVariants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.25, ease: "easeOut" } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.15 } },
} as const;

export function MotionWrapper({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <motion.div key={id} variants={pageVariants} initial="initial" animate="animate" exit="exit">
      <LazyScreen>{children}</LazyScreen>
    </motion.div>
  );
}
