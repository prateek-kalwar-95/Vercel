import React from 'react';
import { cn } from '../../lib/utils';
import { DeploymentStatus } from '../../store/useStore';

interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  status?: DeploymentStatus;
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info';
}

export const Badge = React.forwardRef<HTMLDivElement, BadgeProps>(
  ({ className, status, variant = 'default', children, ...props }, ref) => {
    
    let currentVariant = variant;

    if (status) {
      switch (status) {
        case 'LIVE':
          currentVariant = 'success';
          break;
        case 'FAILED':
          currentVariant = 'error';
          break;
        case 'BUILDING':
        case 'DEPLOYING':
        case 'CLONING':
        case 'UPLOADING':
          currentVariant = 'warning';
          break;
        case 'QUEUED':
        default:
          currentVariant = 'default';
      }
    }

    const variants = {
      default: 'bg-muted text-muted-foreground border-border',
      success: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
      warning: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
      error: 'bg-red-500/10 text-red-500 border-red-500/20',
      info: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
    };

    return (
      <div
        ref={ref}
        className={cn(
          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
          variants[currentVariant],
          className
        )}
        {...props}
      >
        {status && currentVariant === 'success' && <span className="mr-1.5 flex h-1.5 w-1.5 rounded-full bg-emerald-500"></span>}
        {status && currentVariant === 'warning' && <span className="mr-1.5 flex h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>}
        {status && currentVariant === 'error' && <span className="mr-1.5 flex h-1.5 w-1.5 rounded-full bg-red-500"></span>}
        {status && currentVariant === 'default' && <span className="mr-1.5 flex h-1.5 w-1.5 rounded-full bg-muted-foreground"></span>}
        {children || (status && status.charAt(0) + status.slice(1).toLowerCase())}
      </div>
    )
  }
)
Badge.displayName = "Badge"
