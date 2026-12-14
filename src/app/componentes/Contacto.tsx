import { soles } from "@/lib/negocio";

/** Enlaces para llamar o escribir por WhatsApp al cliente (número peruano de 9 dígitos). */
export default function Contacto({ telefono, nombre, monto, codigo }: { telefono: string | null; nombre: string; monto?: number; codigo: string }) {
  const num = (telefono ?? "").replace(/\D/g, "").replace(/^51(?=9\d{8}$)/, "");
  if (!/^9\d{8}$/.test(num)) return <span className="mini">{telefono || "Sin teléfono"}</span>;
  const texto = `Hola ${nombre.split(" ")[0]}, le saludamos de Préstamos Costa Norte. Le recordamos su pago del préstamo ${codigo}${
    monto ? ` por ${soles(monto)}` : ""}. Puede pagar en cualquiera de nuestras agencias en efectivo, por Yape o por transferencia.`;
  return (
    <span className="contacto">
      <span className="tel">{num.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3")}</span>
      <a href={`tel:+51${num}`} className="boton sec chico no-imprimir" data-accion="llamar">Llamar</a>
      <a href={`https://wa.me/51${num}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" className="boton chico wsp no-imprimir" data-accion="whatsapp">WhatsApp</a>
    </span>
  );
}
