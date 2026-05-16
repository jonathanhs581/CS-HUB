import { useState } from 'react'
import { LoaderCircleIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { runInBackground } from '@/lib/async'

import { useDeleteCannedResponseMutation } from '../mutations'
import { useCannedResponsesQuery } from '../queries'
import type { CannedResponse } from '../types'
import { CannedResponseFormDialog } from './CannedResponseFormDialog'

export function CannedResponsesPage() {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingResponse, setEditingResponse] = useState<CannedResponse | null>(
    null,
  )
  const [deleteTarget, setDeleteTarget] = useState<CannedResponse | null>(null)
  const responsesQuery = useCannedResponsesQuery({})
  const deleteMutation = useDeleteCannedResponseMutation()
  const responses = responsesQuery.data ?? []

  return (
    <main className="flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold">Canned responses</h1>
            <p className="text-sm text-muted-foreground">
              {responses.length} template{responses.length === 1 ? '' : 's'}
            </p>
          </div>
          <Button
            onClick={() => {
              setEditingResponse(null)
              setDialogOpen(true)
            }}
            type="button"
          >
            <PlusIcon className="size-4" />
            New
          </Button>
        </header>

        <section className="rounded-lg border border-border bg-card">
          {responsesQuery.isPending ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading templates
            </div>
          ) : responsesQuery.isError ? (
            <div className="grid min-h-64 place-items-center p-6 text-center">
              <Button
                onClick={() => {
                  runInBackground(responsesQuery.refetch())
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                Retry
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shortcut</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead>Content</TableHead>
                  <TableHead className="w-24 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {responses.map((response) => (
                  <TableRow key={response.id}>
                    <TableCell>
                      <Badge variant="outline">{response.shortcut}</Badge>
                    </TableCell>
                    <TableCell className="font-medium">{response.title}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {response.category ?? 'general'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {response.sessionId ?? 'All sessions'}
                    </TableCell>
                    <TableCell className="max-w-md truncate text-muted-foreground">
                      {response.content}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          onClick={() => {
                            setEditingResponse(response)
                            setDialogOpen(true)
                          }}
                          size="icon-sm"
                          type="button"
                          variant="ghost"
                        >
                          <PencilIcon className="size-4" />
                        </Button>
                        <Button
                          onClick={() => setDeleteTarget(response)}
                          size="icon-sm"
                          type="button"
                          variant="ghost"
                        >
                          <Trash2Icon className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>

      <CannedResponseFormDialog
        onOpenChange={setDialogOpen}
        open={dialogOpen}
        response={editingResponse}
      />

      <AlertDialog
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete template?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the canned response from the app.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (!deleteTarget) return
                deleteMutation.mutate(
                  { id: deleteTarget.id },
                  { onSuccess: () => setDeleteTarget(null) },
                )
              }}
              variant="destructive"
            >
              {deleteMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
