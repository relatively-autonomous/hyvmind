import {
  createActorWithConfig,
  useInternetIdentity,
} from "@caffeineai/core-infrastructure";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { createActor as createBaseActor } from "../backend";
import type { CreateActorOptions, ExternalBlob } from "../backend";
import type { backendInterface } from "../backend.d";

function createActorWithDefaults(
  canisterId: string,
  _uploadFile: (file: ExternalBlob) => Promise<Uint8Array>,
  _downloadFile: (file: Uint8Array) => Promise<ExternalBlob>,
  options: CreateActorOptions = {},
) {
  return createBaseActor(canisterId, _uploadFile, _downloadFile, {
    ...options,
    agentOptions: {
      ...options.agentOptions,
      retryTimes: 1,
    },
  });
}

export interface ActorContextValue {
  actor: backendInterface | null;
  isFetching: boolean;
}

const ActorContext = createContext<ActorContextValue | null>(null);

export function ActorProvider({ children }: { children: ReactNode }) {
  const { identity, isInitializing } = useInternetIdentity();
  const queryClient = useQueryClient();
  const principalText = identity?.getPrincipal().toText();

  const actorQuery = useQuery({
    queryKey: ["actor", principalText],
    queryFn: async () => {
      const actor = await createActorWithConfig(
        createActorWithDefaults as unknown as Parameters<
          typeof createActorWithConfig
        >[0],
        identity ? { agentOptions: { identity } } : undefined,
      );
      const withAccessControl = actor as unknown as {
        _initializeAccessControl?: () => Promise<void>;
      };
      if (typeof withAccessControl._initializeAccessControl === "function") {
        await withAccessControl._initializeAccessControl();
      }
      return actor as unknown as backendInterface;
    },
    staleTime: Number.POSITIVE_INFINITY,
    enabled: !isInitializing,
  });

  const hasResolvedRef = useRef(false);
  const previousPrincipalRef = useRef<string | null>(null);

  useEffect(() => {
    if (!actorQuery.data) return;
    const currentPrincipal = principalText ?? null;
    if (!hasResolvedRef.current) {
      hasResolvedRef.current = true;
      previousPrincipalRef.current = currentPrincipal;
      return;
    }
    if (previousPrincipalRef.current === currentPrincipal) return;
    previousPrincipalRef.current = currentPrincipal;
    queryClient.invalidateQueries({
      predicate: (query) => !query.queryKey.includes("actor"),
    });
    queryClient.refetchQueries({
      predicate: (query) => !query.queryKey.includes("actor"),
    });
  }, [actorQuery.data, principalText, queryClient]);

  const value = useMemo<ActorContextValue>(
    () => ({
      actor: actorQuery.data ?? null,
      isFetching: isInitializing || actorQuery.isFetching,
    }),
    [actorQuery.data, actorQuery.isFetching, isInitializing],
  );

  return (
    <ActorContext.Provider value={value}>{children}</ActorContext.Provider>
  );
}

export function useSharedActor(): ActorContextValue {
  const context = useContext(ActorContext);
  if (!context) {
    throw new Error("useSharedActor must be used within ActorProvider");
  }
  return context;
}
