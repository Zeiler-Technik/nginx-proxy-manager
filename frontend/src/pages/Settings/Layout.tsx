import cn from "classnames";
import { useSearchParams } from "react-router-dom";
import { T } from "src/locale";
import AcmeServers from "./AcmeServers";
import DefaultSite from "./DefaultSite";

const SECTIONS = [
	{ id: "default-site", label: "settings.default-site", component: DefaultSite },
	{ id: "acme-servers", label: "acme-servers", component: AcmeServers },
];

export default function Layout() {
	// Taken from https://preview.tabler.io/settings.html
	// Refer to that when updating this content
	const [searchParams, setSearchParams] = useSearchParams();
	const active = SECTIONS.find((s) => s.id === searchParams.get("section")) ?? SECTIONS[0];
	const Section = active.component;

	return (
		<div className="card mt-4">
			<div className="card-status-top bg-teal" />
			<div className="card-table">
				<div className="card-header">
					<div className="row w-full">
						<h2 className="mt-1 mb-0">
							<T id="settings" />
						</h2>
					</div>
				</div>
				<div className="row g-0">
					<div className="col-12 col-md-3 border-end">
						<div className="card-body mt-0 pt-0">
							<nav className="list-group list-group-transparent">
								{SECTIONS.map((section) => (
									<a
										key={section.id}
										href={`?section=${section.id}`}
										aria-current={section.id === active.id ? "page" : undefined}
										className={cn(
											"list-group-item list-group-item-action d-flex align-items-center",
											{ active: section.id === active.id },
										)}
										onClick={(e) => {
											e.preventDefault();
											setSearchParams({ section: section.id });
										}}
									>
										<T id={section.label} />
									</a>
								))}
							</nav>
						</div>
					</div>
					<div className="col-12 col-md-9 d-flex flex-column">
						<Section />
					</div>
				</div>
			</div>
		</div>
	);
}
