import { motion as Motion, useReducedMotion } from "framer-motion"

const PageTransition = ({ children }) => {
  const reduced = useReducedMotion()
  return (
    <Motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.4, ease: "easeInOut" }}
    >
      {children}
    </Motion.div>
  )
}

export default PageTransition
