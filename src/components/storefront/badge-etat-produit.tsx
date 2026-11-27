import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  ProductAvailabilityResult,
  ProductAvailabilityStatus,
} from '@/modules/inventory';

const STATUS_TO_VARIANT: Record<ProductAvailabilityStatus, BadgeProps['variant']> = {
  IN_STOCK: 'default',
  PREORDER: 'preorder',
  TEMPORARILY_UNAVAILABLE: 'unavailable',
  SOLD_OUT: 'soldout',
};

export function BadgeEtatProduit({
  availability,
  className,
}: {
  availability: Pick<ProductAvailabilityResult, 'status' | 'label'>;
  className?: string;
}) {
  return (
    <Badge
      variant={STATUS_TO_VARIANT[availability.status]}
      data-badge-etat={availability.status}
      className={className}
    >
      {availability.label}
    </Badge>
  );
}
